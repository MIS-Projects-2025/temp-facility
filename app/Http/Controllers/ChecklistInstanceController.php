<?php

namespace App\Http\Controllers;

use App\Models\Checklist;
use App\Models\ChecklistInstance;
use App\Services\ChecklistCoverageService;
use App\Traits\MassDeletesByIds;
use App\Traits\ParseRequestTrait;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class ChecklistInstanceController extends Controller
{
  use MassDeletesByIds;
  use ParseRequestTrait;

  private const STATUSES = ['unverified', 'verified', 'all'];

  public function index(Request $request, ChecklistCoverageService $coverage)
  {
    $f = $this->readFilters($request);
    $perPage = max(10, min(100, $request->integer('perPage', 30)));

    // Sidebar: one row per checklist with its counts under the current date/search filters.
    $counts = $this->checklistCounts($f);
    $checklists = Checklist::withTrashed()
      ->orderBy('name')
      ->get(['id', 'name', 'form_control_no', 'is_hidden', 'deleted_at'])
      ->map(function ($c) use ($counts) {
        $row = $counts->get($c->id);
        $total = (int) ($row->total ?? 0);
        $resolved = (int) ($row->resolved ?? 0);

        return [
          'id'              => $c->id,
          'name'            => $c->name,
          'form_control_no' => $c->form_control_no,
          'is_hidden'       => (bool) $c->is_hidden,
          'archived'        => $c->deleted_at !== null,
          'total'           => $total,
          'resolved'        => $resolved,
          'pending'         => $total - $resolved,
        ];
      })
      ->filter(fn($c) => !$c['archived'] || $c['total'] > 0 || $c['id'] === $f['checklistId'])
      ->values();

    $instances = null;
    if ($f['view'] === 'list') {
      $query = ChecklistInstance::with([
        'results.asset:id,code',
        'results.item.item',
        'checklist',
        'verifier:EMPLOYID,FIRSTNAME,LASTNAME,JOB_TITLE',
        'creator:EMPLOYID,FIRSTNAME,LASTNAME,JOB_TITLE',
        'approver:EMPLOYID,FIRSTNAME,LASTNAME,JOB_TITLE',
        'allApprovers.employee:EMPLOYID,FIRSTNAME,LASTNAME,JOB_TITLE',
      ])->withCount('lateResults');

      $this->applyStatus($query, $f['status']);
      $this->applyScope($query, $f);
      if ($f['checklistId']) {
        $query->where('checklist_id', $f['checklistId']);
      }

      $instances = $query->orderByDesc('created_at')->orderByDesc('id')->paginate($perPage)->withQueryString();

      $coverage->annotateInstances($instances->getCollection());
      $this->attachApprovalState($instances);
    }

    $history = null;
    if ($f['view'] === 'history' && $f['checklistId']) {
      $history = $coverage->history($f['checklistId'], $f['group'], $f['from'], $f['to'], $f['search'] ?: null);
    }

    $payload = [
      'checklistInstance' => $instances,
      'history'           => $history,
      'checklists'        => $checklists,
      'filters'           => [
        'view'        => $f['view'],
        'status'      => $f['status'],
        'checklistId' => $f['checklistId'],
        'dateFrom'    => $f['from']?->toDateString(),
        'dateTo'      => $f['to']?->toDateString(),
        'search'      => $f['search'] !== '' ? $f['search'] : null,
        'period'      => $f['period'],
        'group'       => $f['group'],
        'page'        => $instances ? $instances->currentPage() : 1,
      ],
      'perPage'           => $perPage,
      'totalEntries'      => ChecklistInstance::count(),
    ];

    return $request->wantsJson()
      ? response()->json($payload)
      : Inertia::render('ChecklistInstanceList', $payload);
  }

  // ---------------------------------------------------------------------------------
  // Filters
  // ---------------------------------------------------------------------------------

  private function readFilters(Request $request): array
  {
    $status = $request->input('status');
    if (!in_array($status, self::STATUSES, true)) {
      // old links used ?verified=1
      $status = $request->has('verified') && $request->boolean('verified') ? 'verified' : 'unverified';
    }

    $checklistId = $request->integer('checklistId') ?: null;
    if (!$checklistId) {
      $raw = $request->input('checklistIds');
      $legacy = collect(is_array($raw) ? $raw : explode(',', (string) $raw))
        ->filter(fn($v) => $v !== '' && $v !== null)
        ->map(fn($v) => (int) $v)
        ->first();
      $checklistId = $legacy ?: null;
    }

    $group = $request->input('group');
    if (!is_string($group) || !preg_match('/^(s\d+|none)$/', $group)) {
      $group = null;
    }

    return [
      'view'        => $request->input('view') === 'history' ? 'history' : 'list',
      'status'      => $status,
      'checklistId' => $checklistId,
      'from'        => $this->parseBoundary($request->input('dateFrom') ?: $request->input('createdAtStart') ?: $request->input('created_at_start'), false),
      'to'          => $this->parseBoundary($request->input('dateTo') ?: $request->input('createdAtEnd') ?: $request->input('created_at_end'), true),
      'search'      => trim((string) $request->input('search', '')),
      'period'      => $request->integer('period') ?: null,
      'group'       => $group,
    ];
  }

  /** "2026-12-15" means the whole day; anything with a time is used as-is. */
  private function parseBoundary($input, bool $endOfDay): ?Carbon
  {
    if (!$input) {
      return null;
    }

    try {
      $date = Carbon::parse((string) $input);
    } catch (\Throwable $e) {
      return null;
    }

    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', trim((string) $input))) {
      return $endOfDay ? $date->endOfDay() : $date->startOfDay();
    }

    return $date;
  }

  /** Date range, asset-code search and "submissions for this period" (history drill-down). */
  private function applyScope($query, array $f)
  {
    return $query
      ->when($f['from'], fn($q, $from) => $q->where('created_at', '>=', $from))
      ->when($f['to'], fn($q, $to) => $q->where('created_at', '<=', $to))
      ->when($f['search'] !== '', function ($q) use ($f) {
        $q->whereIn('checklist_instances.id', function ($sub) use ($f) {
          $sub->select('r.checklist_instance_id')
            ->from('checklist_item_results as r')
            ->join('assets as a', 'a.id', '=', 'r.asset_id')
            ->where('a.code', 'like', '%' . $f['search'] . '%');
        });
      })
      ->when($f['period'], function ($q, $period) {
        $start = Carbon::createFromTimestampUTC($period)->format('Y-m-d H:i:s');
        $q->whereIn('checklist_instances.id', function ($sub) use ($start) {
          $sub->select('checklist_instance_id')
            ->from('checklist_item_results')
            ->where('period_start', $start);
        });
      });
  }

  /**
   * Resolved = punctual+verified OR late+approved. Wrapped in its own group so the OR
   * can't leak into the other filters.
   */
  private function applyStatus($query, string $status)
  {
    if ($status === 'all') {
      return $query;
    }

    $resolved = $status === 'verified';

    return $query->where(function ($q) use ($resolved) {
      $q->where(function ($q) use ($resolved) {
        $q->where(fn($q) => $q->where('submission_type', '!=', 'late')->orWhereNull('submission_type'))
          ->when($resolved, fn($q) => $q->whereNotNull('verified_at'), fn($q) => $q->whereNull('verified_at'));
      })->orWhere(function ($q) use ($resolved) {
        $q->where('submission_type', 'late')
          ->when($resolved, fn($q) => $q->whereNotNull('approved_at'), fn($q) => $q->whereNull('approved_at'));
      });
    });
  }

  private function checklistCounts(array $f): Collection
  {
    $resolvedSql = "CASE WHEN (submission_type = 'late' AND approved_at IS NOT NULL)
      OR (COALESCE(submission_type, 'punctual') <> 'late' AND verified_at IS NOT NULL) THEN 1 ELSE 0 END";

    $query = DB::table('checklist_instances')
      ->selectRaw("checklist_id, COUNT(*) AS total, SUM({$resolvedSql}) AS resolved")
      ->groupBy('checklist_id');

    $this->applyScope($query, $f);

    return $query->get()->keyBy('checklist_id');
  }

  /** Who can approve this instance right now, and why not. */
  private function attachApprovalState($instances): void
  {
    $instanceIds = $instances->pluck('id');
    $userId = session('emp_data')['emp_id'] ?? null;

    $approverRows = DB::table('checklist_approvers')
      ->where('instance_type', 'checklist')->whereIn('instance_id', $instanceIds)
      ->get()->groupBy('instance_id');

    $instances->through(function ($instance) use ($approverRows, $userId) {
      $rows     = $approverRows->get($instance->id, collect());
      $mine     = $rows->first(fn($r) => (string) $r->user_id === (string) $userId && $r->status === 'pending');
      $approved = $rows->where('status', 'approved')->pluck('level')->map(fn($l) => (int) $l)->unique();

      $instance->is_approver     = (bool) $mine;
      $instance->can_approve_now = false;
      $instance->deny_reason     = null;

      if ($mine) {
        $level   = (int) $mine->level;
        $blocked = $rows->pluck('level')->map(fn($l) => (int) $l)->unique()
          ->filter(fn($l) => $l < $level)->diff($approved);

        if ($approved->contains($level))  $instance->deny_reason = 'level_already_approved';
        elseif ($blocked->isNotEmpty())   $instance->deny_reason = 'previous_level_pending';
        else                              $instance->can_approve_now = true;
      }
      return $instance;
    });
  }

  // ---------------------------------------------------------------------------------
  // Actions (unchanged)
  // ---------------------------------------------------------------------------------

  public function verify(Request $request)
  {
    $ids    = array_values(array_filter($request->all(), 'is_numeric'));
    $userId = session('emp_data.emp_id');

    if (!$userId || empty($ids)) {
      return response()->json(['status' => 'error', 'message' => 'Missing user info or no instances selected.'], 400);
    }

    $updated = ChecklistInstance::whereIn('id', $ids)
      ->where(fn($q) => $q->where('submission_type', '!=', 'late')->orWhereNull('submission_type'))
      ->whereNull('verified_at')
      ->update(['verified_at' => now(), 'verified_by' => $userId]);

    if ($updated === 0) {
      return response()->json([
        'status' => 'error',
        'message' => 'Nothing verified. Late submissions must go through approval.'
      ], 422);
    }

    $skipped = count($ids) - $updated;
    return response()->json([
      'status' => 'success',
      'message' => "$updated verified" . ($skipped ? ", $skipped skipped (late or already verified)." : '.')
    ]);
  }

  public function approve(Request $request, $instanceId)
  {
    $userId = session('emp_data.emp_id');

    return DB::transaction(function () use ($request, $instanceId, $userId) {
      $rows = DB::table('checklist_approvers')
        ->where('instance_type', 'checklist')->where('instance_id', $instanceId)
        ->lockForUpdate()->get();

      $mine = $rows->first(fn($r) => (string) $r->user_id === (string) $userId && $r->status === 'pending');
      if (!$mine) {
        return response()->json(['status' => 'error', 'message' => 'Not authorized'], 403);
      }

      $level    = (int) $mine->level;
      $levels   = $rows->pluck('level')->map(fn($l) => (int) $l)->unique();
      $approved = $rows->where('status', 'approved')->pluck('level')->map(fn($l) => (int) $l)->unique();

      if ($approved->contains($level)) {
        return response()->json(['status' => 'error', 'message' => 'This level is already approved'], 409);
      }
      if ($levels->filter(fn($l) => $l < $level)->diff($approved)->isNotEmpty()) {
        return response()->json(['status' => 'error', 'message' => 'Previous level not yet approved'], 403);
      }

      DB::table('checklist_approvers')->where('id', $mine->id)->update([
        'status' => 'approved',
        'decided_at' => now(),
        'remarks' => $request->input('remarks'),
      ]);

      if ($levels->diff($approved->merge([$level]))->isEmpty()) {   // every level has an approval
        ChecklistInstance::where('id', $instanceId)->update(['approved_by' => $userId, 'approved_at' => now()]);
      }

      return response()->json(['status' => 'ok']);
    });
  }
}
