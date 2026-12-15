<?php

namespace App\Services;

use App\Models\Schedule;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Two jobs:
 *
 * 1. annotateInstances(): decide whether a submitted checklist is really partial.
 *    Items are grouped by schedule (e.g. "Daily" x10, "Weekly" x4). A group counts as
 *    attempted when at least one of its items was answered. A submission is PARTIAL only
 *    when an attempted group still has unanswered items that nobody covered for the same
 *    period in another submission. A group that was not attempted at all (e.g. the weekly
 *    items on a daily-only submission) is NOT partial, it is reported as "not included".
 *
 * 2. history(): the asset x period grid (done / late / partial / missed / open).
 *
 * Note: one instance covers one asset (recordResult takes a single asset_id).
 * Period strings are compared as raw DB strings (period_start is stored in UTC).
 */
class ChecklistCoverageService
{
  private const TZ = 'Asia/Manila';
  private const MAX_PERIODS = 62;
  private const MAX_ASSETS = 300;

  // ---------------------------------------------------------------------------------
  // 1. Partial vs complete
  // ---------------------------------------------------------------------------------

  public function annotateInstances(Collection $instances): void
  {
    if ($instances->isEmpty()) {
      return;
    }

    $itemsByChecklist = $this->itemsByChecklist($instances->pluck('checklist_id')->unique()->all());

    $plans = [];
    $lookups = [];

    foreach ($instances as $instance) {
      $items = $itemsByChecklist->get($instance->checklist_id, collect());
      $itemMeta = $items->keyBy('id');
      $answered = array_flip($instance->results->pluck('checklist_item_id')->unique()->all());

      // Tell the UI which schedule each result belongs to (so the modal can group by schedule).
      foreach ($instance->results as $result) {
        $meta = $itemMeta->get($result->checklist_item_id);
        $result->schedule_key = $meta && $meta->schedule_id ? 's' . $meta->schedule_id : 'none';
        $result->schedule_name = $meta && $meta->schedule_id
          ? ($meta->schedule_name ?: 'Schedule #' . $meta->schedule_id)
          : 'No schedule';
      }

      // period_start of this submission per schedule group (used to look for coverage elsewhere)
      $groupPeriods = [];
      foreach ($instance->results as $result) {
        $raw = $result->getRawOriginal('period_start');
        if ($raw && !isset($groupPeriods[$result->schedule_key])) {
          $groupPeriods[$result->schedule_key] = $raw;
        }
      }

      $assetId = $instance->results->first()?->asset_id;
      $groups = [];
      $notIncluded = [];

      $byGroup = $items->groupBy(fn($i) => $i->schedule_id ? 's' . $i->schedule_id : 'none');

      foreach ($byGroup as $key => $groupItems) {
        $first = $groupItems->first();
        $name = $first->schedule_id ? ($first->schedule_name ?: 'Schedule #' . $first->schedule_id) : 'No schedule';
        $answeredItems = $groupItems->filter(fn($i) => isset($answered[$i->id]));

        if ($answeredItems->isEmpty()) {
          $notIncluded[] = [
            'key'           => $key,
            'schedule_name' => $name,
            'item_count'    => $groupItems->count(),
          ];
          continue;
        }

        $missing = $groupItems->reject(fn($i) => isset($answered[$i->id]))->values();
        $periodStart = $groupPeriods[$key] ?? null;

        if ($periodStart && $assetId) {
          foreach ($missing as $m) {
            $lookups[] = [$assetId, $m->id, $periodStart];
          }
        }

        $groups[] = [
          'key'          => $key,
          'schedule_id'  => $first->schedule_id,
          'schedule_name' => $name,
          'total'        => $groupItems->count(),
          'answered'     => $answeredItems->count(),
          'missing'      => $missing,
          'period_start' => $periodStart,
        ];
      }

      $plans[$instance->id] = [
        'asset_id'     => $assetId,
        'groups'       => $groups,
        'not_included' => $notIncluded,
      ];
    }

    $covered = $this->findCoveredElsewhere($lookups);

    foreach ($instances as $instance) {
      $plan = $plans[$instance->id];
      $groups = [];
      $missingTotal = 0;

      foreach ($plan['groups'] as $g) {
        $stillMissing = [];
        $coveredElsewhere = 0;

        foreach ($g['missing'] as $m) {
          $k = $plan['asset_id'] . '|' . $m->id . '|' . $g['period_start'];
          if ($g['period_start'] && isset($covered[$k])) {
            $coveredElsewhere++;
            continue;
          }
          $stillMissing[] = [
            'checklist_item_id' => $m->id,
            'name'              => $m->name,
            'criteria'          => $m->criteria,
          ];
        }

        $missingTotal += count($stillMissing);
        $groups[] = [
          'key'               => $g['key'],
          'schedule_id'       => $g['schedule_id'],
          'schedule_name'     => $g['schedule_name'],
          'total'             => $g['total'],
          'answered'          => $g['answered'],
          'covered_elsewhere' => $coveredElsewhere,
          'missing'           => $stillMissing,
        ];
      }

      $instance->setAttribute('coverage', [
        'status'        => $missingTotal > 0 ? 'partial' : 'complete',
        'missing_count' => $missingTotal,
        'groups'        => $groups,
        'not_included'  => $plan['not_included'],
      ]);
    }
  }

  private function itemsByChecklist(array $checklistIds): Collection
  {
    return DB::table('checklist_items as ci')
      ->join('check_items as i', 'i.id', '=', 'ci.item_id')
      ->leftJoin('entity_checklist_item_schedules as ecs', 'ecs.checklist_item_id', '=', 'ci.id')
      ->leftJoin('schedules as s', 's.id', '=', 'ecs.schedule_id')
      ->whereIn('ci.checklist_id', $checklistIds)
      ->orderBy('ci.sort_order')
      ->orderBy('ci.id')
      ->get([
        'ci.id',
        'ci.checklist_id',
        'ci.criteria',
        'ci.sort_order',
        'i.name',
        's.id as schedule_id',
        's.schedule_name',
      ])
      ->groupBy('checklist_id');
  }

  /**
   * Items that look unanswered in one submission but were answered for the same asset and
   * the same period in another submission (e.g. weekly part finished later in the week).
   */
  private function findCoveredElsewhere(array $lookups): array
  {
    if (empty($lookups)) {
      return [];
    }

    $assets = array_values(array_unique(array_column($lookups, 0)));
    $items = array_values(array_unique(array_column($lookups, 1)));
    $starts = array_values(array_unique(array_column($lookups, 2)));

    $rows = DB::table('checklist_item_results')
      ->whereIn('asset_id', $assets)
      ->whereIn('checklist_item_id', $items)
      ->whereIn('period_start', $starts)
      ->get(['asset_id', 'checklist_item_id', 'period_start']);

    $set = [];
    foreach ($rows as $r) {
      $set[$r->asset_id . '|' . $r->checklist_item_id . '|' . $r->period_start] = true;
    }
    return $set;
  }

  // ---------------------------------------------------------------------------------
  // 2. History grid
  // ---------------------------------------------------------------------------------

  /**
   * Cell format: [status, answeredItemCount, hasUnverified(0|1)]
   * status: done | late | partial | missed | open | na
   */
  public function history(int $checklistId, ?string $groupKey, ?Carbon $from, ?Carbon $to, ?string $search = null): array
  {
    $now = Carbon::now(self::TZ);
    $groups = $this->historyGroups($checklistId, $now);

    $summaries = $groups->map(fn($g) => [
      'key'           => $g['key'],
      'schedule_id'   => $g['schedule_id'],
      'schedule_name' => $g['schedule_name'],
      'item_count'    => $g['item_count'],
      'trackable'     => $g['trackable'],
    ])->values()->all();

    $active = $groups->firstWhere('key', $groupKey);
    if (!$active || !$active['trackable']) {
      $active = $groups->first(fn($g) => $g['trackable']);
    }

    $empty = [
      'groups'            => $summaries,
      'active_key'        => $active['key'] ?? null,
      'item_count'        => $active['item_count'] ?? 0,
      'periods'           => [],
      'rows'              => [],
      'range'             => null,
      'truncated_periods' => false,
      'truncated_assets'  => false,
    ];

    if (!$active) {
      return $empty;
    }

    // Reinterpret the picked wall-clock dates as Manila time.
    $asManila = fn(Carbon $c) => Carbon::parse($c->format('Y-m-d H:i:s'), self::TZ);

    $rangeTo = $to ? $asManila($to) : $now->copy();
    if ($rangeTo->gt($now)) {
      $rangeTo = $now->copy();
    }
    $rangeFrom = $from ? $asManila($from) : $rangeTo->copy()->subDays(13)->startOfDay();
    if ($rangeFrom->gt($rangeTo)) {
      $rangeFrom = $rangeTo->copy()->startOfDay();
    }

    $periods = $this->periodsBetween($active['schedule'], $rangeFrom, $rangeTo);

    // Long periods (weekly and up) need a wider default window to be useful.
    if (!$from && !$to && $periods->isNotEmpty()) {
      $span = $periods->first()[1]->timestamp - $periods->first()[0]->timestamp;
      if ($span >= 5 * 86400) {
        $rangeFrom = $now->copy()->subDays(83)->startOfDay();
        $periods = $this->periodsBetween($active['schedule'], $rangeFrom, $rangeTo);
      }
    }

    $truncatedPeriods = $periods->count() > self::MAX_PERIODS;
    if ($truncatedPeriods) {
      $periods = $periods->slice(-self::MAX_PERIODS)->values();
    }

    $range = [
      'from'     => $rangeFrom->toDateString(),
      'to'       => $rangeTo->toDateString(),
      'explicit' => $from !== null || $to !== null,
    ];

    if ($periods->isEmpty()) {
      return array_merge($empty, ['range' => $range, 'truncated_periods' => $truncatedPeriods]);
    }

    // Assets assigned to this checklist
    $assets = DB::table('checklist_assets as ca')
      ->join('assets as a', 'a.id', '=', 'ca.asset_id')
      ->leftJoin('locations as l', 'l.id', '=', 'a.location_id')
      ->where('ca.checklist_id', $checklistId)
      ->when($search, fn($q) => $q->where('a.code', 'like', '%' . $search . '%'))
      ->orderBy('a.code')
      ->limit(self::MAX_ASSETS + 1)
      ->get(['a.id', 'a.code', 'l.location_name']);

    $truncatedAssets = $assets->count() > self::MAX_ASSETS;
    $assets = $assets->take(self::MAX_ASSETS)->values();

    $itemIds = $active['item_ids'];
    $itemTotal = count($itemIds);
    $toDb = fn($c) => $c->copy()->utc()->format('Y-m-d H:i:s');

    $results = $assets->isEmpty() ? collect() : DB::table('checklist_item_results as cir')
      ->join('checklist_instances as inst', 'inst.id', '=', 'cir.checklist_instance_id')
      ->whereIn('cir.asset_id', $assets->pluck('id')->all())
      ->whereIn('cir.checklist_item_id', $itemIds)
      ->where('cir.period_start', '>=', $toDb($periods->first()[0]))
      ->where('cir.period_start', '<=', $toDb($periods->last()[0]))
      ->get([
        'cir.asset_id',
        'cir.checklist_item_id',
        'cir.period_start',
        'cir.period_end',
        'cir.checked_at',
        'inst.submission_type',
        'inst.verified_at',
        'inst.approved_at',
      ]);

    // asset => period timestamp => item => ['late' => bool, 'resolved' => bool]
    $byAsset = [];
    foreach ($results as $r) {
      $ts = Carbon::parse($r->period_start, 'UTC')->timestamp;
      $late = $r->period_end && $r->checked_at > $r->period_end; // same string compare the SQL uses
      $resolved = $r->submission_type === 'late' ? $r->approved_at !== null : $r->verified_at !== null;
      $current = $byAsset[$r->asset_id][$ts][$r->checklist_item_id] ?? null;
      if ($current === null || ($current['late'] && !$late)) {
        $byAsset[$r->asset_id][$ts][$r->checklist_item_id] = ['late' => $late, 'resolved' => $resolved];
      }
    }

    // Before the first-ever result of this group, nothing was being tracked yet.
    $firstStart = DB::table('checklist_item_results')->whereIn('checklist_item_id', $itemIds)->min('period_start');
    $trackStart = $firstStart ? Carbon::parse($firstStart, 'UTC')->timestamp : null;
    $nowTs = $now->timestamp;

    $rows = $assets->map(function ($asset) use ($periods, $byAsset, $trackStart, $nowTs, $itemTotal) {
      $cells = [];
      foreach ($periods as $p) {
        $ts = $p[0]->timestamp;
        $endTs = $p[1]->timestamp;
        $map = $byAsset[$asset->id][$ts] ?? [];
        $n = count($map);
        $unverified = collect($map)->contains(fn($m) => !$m['resolved']) ? 1 : 0;

        if ($n === 0) {
          if ($trackStart === null || $ts < $trackStart) {
            $status = 'na';
          } elseif ($endTs <= $nowTs) {
            $status = 'missed';
          } else {
            $status = 'open';
          }
        } elseif ($n < $itemTotal) {
          $status = 'partial';
        } else {
          $status = collect($map)->contains(fn($m) => $m['late']) ? 'late' : 'done';
        }

        $cells[] = [$status, $n, $unverified];
      }

      return [
        'asset_id' => $asset->id,
        'code'     => $asset->code,
        'location' => $asset->location_name,
        'cells'    => $cells,
      ];
    })->all();

    return [
      'groups'            => $summaries,
      'active_key'        => $active['key'],
      'item_count'        => $itemTotal,
      'periods'           => $periods->map(fn($p) => [
        'start' => $p[0]->copy()->setTimezone(self::TZ)->toIso8601String(),
        'end'   => $p[1]->copy()->setTimezone(self::TZ)->toIso8601String(),
        'ts'    => $p[0]->timestamp,
      ])->all(),
      'rows'              => $rows,
      'range'             => $range,
      'truncated_periods' => $truncatedPeriods,
      'truncated_assets'  => $truncatedAssets,
    ];
  }

  private function historyGroups(int $checklistId, Carbon $now): Collection
  {
    $rows = DB::table('checklist_items as ci')
      ->join('check_items as i', 'i.id', '=', 'ci.item_id')
      ->leftJoin('entity_checklist_item_schedules as ecs', 'ecs.checklist_item_id', '=', 'ci.id')
      ->leftJoin('schedules as s', 's.id', '=', 'ecs.schedule_id')
      ->where('ci.checklist_id', $checklistId)
      ->orderBy('ci.sort_order')
      ->orderBy('ci.id')
      ->get(['ci.id', 's.id as schedule_id', 's.schedule_name']);

    $scheduleIds = $rows->pluck('schedule_id')->filter()->unique()->values()->all();
    $schedules = Schedule::whereIn('id', $scheduleIds)->get()->keyBy('id');

    return $rows
      ->groupBy(fn($r) => $r->schedule_id ? 's' . $r->schedule_id : 'none')
      ->map(function ($items, $key) use ($schedules, $now) {
        $first = $items->first();
        $schedule = $first->schedule_id ? $schedules->get($first->schedule_id)?->toArray() : null;

        return [
          'key'           => $key,
          'schedule_id'   => $first->schedule_id,
          'schedule_name' => $first->schedule_id ? ($first->schedule_name ?: 'Schedule #' . $first->schedule_id) : 'No schedule',
          'item_ids'      => $items->pluck('id')->all(),
          'item_count'    => $items->count(),
          'schedule'      => $schedule,
          'trackable'     => $schedule !== null && $this->isTrackable($schedule, $now),
        ];
      })
      ->values();
  }

  /** Hour-based and multi-year schedules can't be laid out as periods. */
  private function isTrackable(array $schedule, Carbon $now): bool
  {
    try {
      PeriodGeneratorService::generate($now->copy()->subDays(2), $schedule);
      return true;
    } catch (\Throwable $e) {
      if (!($e instanceof \InvalidArgumentException)) {
        Log::warning('Schedule period probe failed', ['schedule_id' => $schedule['id'] ?? null, 'error' => $e->getMessage()]);
      }
      return false;
    }
  }

  private function periodsBetween(array $schedule, Carbon $from, Carbon $to): Collection
  {
    try {
      $generated = PeriodGeneratorService::generate($from->copy(), $schedule);
    } catch (\InvalidArgumentException $e) {
      return collect();
    }

    $fromTs = $from->timestamp;
    $limitTs = min($to->timestamp, Carbon::now(self::TZ)->timestamp);

    return collect($generated)
      ->filter(fn($p) => $p[1]->timestamp > $fromTs && $p[0]->timestamp <= $limitTs)
      ->sortBy(fn($p) => $p[0]->timestamp)
      ->values();
  }
}
