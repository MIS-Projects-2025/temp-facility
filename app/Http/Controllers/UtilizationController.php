<?php

namespace App\Http\Controllers;

use App\Models\{ChecklistInstance, ChecklistItemResult, EquipmentModel};
use App\Services\BulkUpserter;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class UtilizationController extends Controller
{
  private const KEYS = ['Air compressor' => 'air', 'Vacuum pump' => 'vac', 'Chiller' => 'chiller', 'Genset' => 'gen'];
  private const LPS_TO_M3_MIN = 0.06;

  public function index(Request $request)
  {
    $request->validate(['date' => 'nullable|date_format:Y-m-d']);
    $today = Carbon::now('Asia/Manila')->toDateString();
    $date = Carbon::parse($request->input('date', $today), 'Asia/Manila');

    $current = $this->week($date);
    $previous = $this->week($date->copy()->subWeek());
    foreach ($current as $key => &$e) $e['last'] = $previous[$key]['util'] ?? null;

    return Inertia::render('WeeklyEquipmentUtilization/UtilizationPage', ['data' => [
      'weekEnding' => $date->toDateString(),
      'date'       => $date->format('F j, Y'),
      'isToday'    => $date->toDateString() === $today,
      'equipment'  => $current,
    ]]);
  }

  /** Latest result per "item:asset" in the range. */
  private function latest(array $itemIds, Carbon $from, Carbon $to, bool $verifiedOnly)
  {
    return DB::table('checklist_item_results as r')
      ->join('checklist_instances as i', 'i.id', '=', 'r.checklist_instance_id')
      ->whereIn('r.checklist_item_id', $itemIds)
      ->whereBetween('r.checked_at', [$from->copy()->utc(), $to->copy()->utc()])
      ->where(fn($q) => $q->whereNull('r.period_end')->orWhereColumn('r.checked_at', '<=', 'r.period_end'))
      ->when($verifiedOnly, fn($q) => $q->where(fn($q) => $q->whereNotNull('i.verified_at')->orWhereNotNull('i.approved_at')))
      ->orderBy('r.checked_at')->orderBy('r.id')
      ->get(['r.asset_id', 'r.checklist_item_id', 'r.item_status', 'i.verified_at', 'i.approved_at'])
      ->keyBy(fn($r) => "{$r->checklist_item_id}:{$r->asset_id}");
  }

  private function week(Carbon $date): array
  {
    $categories = DB::table('equipment_categories')->get();
    $items = $categories->flatMap(fn($c) => [$c->status_item_id, $c->load_item_id])->filter()->all();

    // Typed on the Overall tab: no verification needed.
    $manualItems = $categories->whereIn('load_method', ['flow_lps', 'total_reading'])
      ->pluck('load_item_id')->filter()->values()->all();
    // Everything else comes from checklists and still needs verification.
    $assetItems = array_values(array_diff($items, $manualItems));

    $from = $date->copy()->subDays(6)->startOfDay();
    $to = $date->copy()->endOfDay();

    $verified = $this->latest($assetItems, $from, $to, true);
    $readings = $this->latest($manualItems, $from, $to, false);
    $values = $verified->merge($readings); // disjoint item ids, so no key clashes
    $entries = $this->latest($manualItems, $date->copy()->startOfDay(), $to, false);

    $number = fn($r) => $r && is_numeric($r->item_status) ? (float) $r->item_status : null;
    $entry = fn($r) => $r ? ['value' => (float) $r->item_status] : null;

    $out = [];
    foreach ($categories as $c) {
      $units = DB::table('equipment_units as u')
        ->join('equipment_models as m', 'm.id', '=', 'u.model_id')
        ->join('assets as a', 'a.id', '=', 'u.asset_id')
        ->where('m.category_id', $c->id)
        ->where('u.active_from', '<=', $date->toDateString())
        ->where(fn($q) => $q->whereNull('u.retired_on')->orWhere('u.retired_on', '>', $date->toDateString()))
        ->orderBy('u.unit_no')
        ->get(['u.asset_id', 'u.unit_no', 'a.code', 'm.id as model_id', 'm.name as model', 'm.rated_capacity']);

      $total = $c->load_method === 'total_reading';

      $rows = $units->map(function ($u) use ($c, $verified, $values, $entries, $number, $entry, $total) {
        $raw = $c->status_item_id ? ($verified["{$c->status_item_id}:{$u->asset_id}"]->item_status ?? '') : '';
        // gensets have no status item yet: assumed standby
        $status = $total ? 'standby'
          : (['running' => 'running', 'on' => 'running', 'standby' => 'standby', 'off' => 'off'][str_replace(' ', '', strtolower($raw))] ?? null);
        $capacity = (float) $u->rated_capacity;
        $reading = $c->load_item_id ? $number($values["{$c->load_item_id}:{$u->asset_id}"] ?? null) : null;

        $load = match (true) {
          $total => $capacity, // display only, same as the workbook
          $status === null => null,
          $status !== 'running' => 0,
          $c->load_method === 'full_when_on' => $capacity,
          $reading === null => null,
          $c->load_method === 'percent' => $capacity * $reading / 100,
          default => $reading * self::LPS_TO_M3_MIN,
        };

        return [
          'assetId' => $u->asset_id,
          'name' => $u->code,
          'status' => $status,
          'load' => $load,
          'entry' => $c->load_method === 'flow_lps' ? $entry($entries["{$c->load_item_id}:{$u->asset_id}"] ?? null) : null,
        ];
      });

      $capacity = (float) $units->sum('rated_capacity');
      // any missing value makes the total unknown, never zero
      $used = $total
        ? $number($values["{$c->load_item_id}:"] ?? null)
        : ($rows->contains(fn($r) => $r['load'] === null) ? null : $rows->sum('load'));
      $util = $used === null || $capacity <= 0 ? null : $used / $capacity;

      $remarks = $util === null ? 'INCOMPLETE DATA' : DB::table('utilization_bands')
        ->where('category_id', $c->id)->where('min_pct', '<=', $util * 100)
        ->orderByDesc('min_pct')->value('label');

      $count = fn($s) => $rows->where('status', $s)->count();
      $running = $total ? "{$count('standby')} STANDBY"
        : ($rows->contains(fn($r) => $r['status'] === null) ? 'INCOMPLETE'
          : "{$count('running')} / {$rows->count()} RUNNING" . ($count('standby') ? "\n{$count('standby')} STANDBY" : ''));

      $out[self::KEYS[$c->name]] = [
        'caps' => $units->groupBy('model_id')->map(fn($g) => [
          'id' => $g[0]->model_id,
          'label' => $g[0]->model,
          'size' => (float) $g[0]->rated_capacity,
        ])->values(),
        'units' => $rows,
        'capacity' => $capacity,
        'used' => $used,
        'util' => $util,
        'remarks' => $remarks,
        'running' => $running,
        'total' => $rows->count(),
        'entry' => $total ? $entry($entries["{$c->load_item_id}:"] ?? null) : null,
      ];
    }

    return $out;
  }

  public function saveReading(Request $request)
  {
    $today = Carbon::now('Asia/Manila')->toDateString();

    $v = $request->validate([
      'category' => 'required|in:vac,gen',
      'asset_id' => 'nullable|integer|required_if:category,vac',
      'value'    => 'required|numeric|min:0',
      'date'     => "required|date_format:Y-m-d|before_or_equal:{$today}",
    ]);
    $user = session('emp_data')['emp_id'] ?? null;
    abort_if(!$user, 401, 'Session expired. Please log in again.');

    $category = DB::table('equipment_categories')->where('name', array_search($v['category'], self::KEYS))->first();
    $units = DB::table('equipment_units as u')->join('equipment_models as m', 'm.id', '=', 'u.model_id')
      ->where('m.category_id', $category->id)->whereNull('u.retired_on');

    $assetId = null;
    if ($v['category'] === 'vac') {
      $assetId = (int) $v['asset_id'];
      $capacity = (clone $units)->where('u.asset_id', $assetId)->value('m.rated_capacity');
      abort_unless($capacity, 422, 'That asset is not an active vacuum pump.');
      $max = ceil($capacity / self::LPS_TO_M3_MIN);
    } else {
      $max = $units->sum('m.rated_capacity');
    }
    abort_if($v['value'] > $max, 422, "Value is above the maximum of {$max}.");

    $item = $category->load_item_id;
    $checklistId = DB::table('checklist_items')->where('id', $item)->value('checklist_id');

    $day = Carbon::parse($v['date'], 'Asia/Manila');
    // backdated entries are stamped at noon of that day
    $checkedAt = $v['date'] === $today ? Carbon::now('Asia/Manila') : $day->copy()->setTime(12, 0);

    DB::transaction(function () use ($item, $assetId, $checklistId, $day, $checkedAt, $user, $v) {
      $existing = DB::table('checklist_item_results as r')
        ->where('r.checklist_item_id', $item)->where('r.asset_id', $assetId)
        ->whereBetween('r.checked_at', [$day->copy()->startOfDay()->utc(), $day->copy()->endOfDay()->utc()])
        ->lockForUpdate()->orderByDesc('r.id')
        ->first(['r.id']);

      if ($existing) {
        DB::table('checklist_item_results')->where('id', $existing->id)
          ->update(['item_status' => $v['value'], 'modified_by' => $user]);
        return;
      }

      $instance = ChecklistInstance::create([
        'checklist_id' => $checklistId,
        'created_by' => $user,
        'submission_type' => 'punctual',
      ]);

      $result = new ChecklistItemResult([
        'asset_id' => $assetId,
        'checklist_item_id' => $item,
        'checked_by' => $user,
        'item_status' => (string) $v['value'],
        'checklist_instance_id' => $instance->id,
      ]);
      $result->checked_at = $checkedAt->utc(); // not fillable, so set it directly
      $result->save();
    });

    return response()->json(['status' => 'ok']);
  }

  public function updateCapacities(Request $request)
  {
    // ids must exist, otherwise BulkUpserter would insert new rows
    $rows = array_values($request->validate([
      '*.id' => 'required|integer|exists:equipment_models,id',
      '*.rated_capacity' => 'required|numeric|min:0.0001|max:999999',
    ]));

    $result = (new BulkUpserter(new EquipmentModel(), ['rated_capacity' => ['required', 'numeric', 'gt:0']]))->update($rows);
    abort_if(!empty($result['errors']), 422, implode(' ', $result['errorMessages']));

    return response()->json(['status' => 'ok']);
  }
}
