<?php

namespace Database\Seeders;

use App\Models\CheckItem;
use App\Models\Checklist;
use App\Models\ChecklistItem;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class UtilizationSeeder extends Seeder
{
  // FILL IN: unit number => assets.code. The seeder stops if any is blank or unknown.
  private const ASSET_CODES = [
    'Air compressor' => [1 => 'Aircompressor#1 (75kW)', 2 => 'Aircompressor#2', 3 => 'Aircompressor#3', 4 => 'Aircompressor#4', 5 => 'Aircompressor#5', 6 => 'Aircompressor#6'],
    'Vacuum pump'    => [1 => 'Vacuum #1', 2 => 'Vacuum #2', 3 => 'Vacuum #3'],
    'Chiller'        => [4 => 'Chiller#4', 5 => 'Chiller#5', 6 => 'Chiller#6', 7 => 'Chiller#7', 8 => 'Chiller#8', 9 => 'Chiller#9', 10 => 'Chiller#10', 11 => 'Chiller#11', 13 => 'Chiller#13', 14 => 'Chiller#14', 15 => 'Chiller#15', 16 => 'Chiller#16'],
    'Genset'         => [1 => 'Genset#1', 2 => 'Genset#2', 3 => 'Genset#3', 4 => 'Genset#4'],
  ];

  // [model name, rated capacity, unit numbers]
  private const MODELS = [
    // the unit-to-model split for compressors is inferred from the workbook: VERIFY
    'Air compressor' => [['75 KW (Inverter)', 13, [1]], ['100 KW', 17.2, [2, 3, 4, 5]], ['160 KW (Inverter)', 28.4, [6]]],
    'Vacuum pump'    => [['GHS1600+', 26.6667, [1, 2, 3]]],
    'Chiller'        => [['Hitachi', 20, [4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16]]],
    'Genset'         => [['Cummins', 800, [1, 2, 3, 4]]],
  ];

  private const ACTIVE_FROM = '2026-01-01'; // placeholder

  public function run(): void
  {
    DB::transaction(function () {
      $assets = $this->resolveAssets();

      // Input items that live only on the dashboard's Overall page
      [$flowChecklist, $flowItem] = $this->dashboardItem('Utilization Dashboard - Vacuum Pump Flow', 'Actual Flow', 'l/s');
      [, $gensetItem] = $this->dashboardItem('Utilization Dashboard - Genset Load', 'Genset Load', 'KW');

      foreach ($assets['Vacuum pump'] as $assetId) {
        DB::table('checklist_assets')->insertOrIgnore(['checklist_id' => $flowChecklist, 'asset_id' => $assetId]);
      }

      // name => [unit, checklist_id, status_item_id, load_item_id, load_method]
      $categories = [
        'Air compressor' => ['m3/min', 48, 400, 401, 'percent'],
        'Vacuum pump'    => ['m3/min', 37, 307, $flowItem, 'flow_lps'],
        'Chiller'        => ['TR', 42, 392, null, 'full_when_on'],
        'Genset'         => ['KW', 63, null, $gensetItem, 'total_reading'],
      ];

      foreach ($categories as $name => [$unit, $checklistId, $statusItem, $loadItem, $method]) {
        $this->assertItem($statusItem, $checklistId);
        if ($method === 'percent') $this->assertItem($loadItem, $checklistId);

        DB::table('equipment_categories')->updateOrInsert(['name' => $name], [
          'capacity_unit'  => $unit,
          'checklist_id'   => $checklistId,
          'status_item_id' => $statusItem,
          'load_item_id'   => $loadItem,
          'load_method'    => $method,
        ]);
        $categoryId = DB::table('equipment_categories')->where('name', $name)->value('id');

        foreach (self::MODELS[$name] as [$model, $capacity, $unitNos]) {
          // insertOrIgnore: re-seeding must not overwrite edited capacities
          DB::table('equipment_models')->insertOrIgnore([
            'category_id' => $categoryId,
            'name' => $model,
            'rated_capacity' => $capacity,
          ]);
          $modelId = DB::table('equipment_models')
            ->where(['category_id' => $categoryId, 'name' => $model])->value('id');

          foreach ($unitNos as $no) {
            DB::table('equipment_units')->insertOrIgnore([
              'asset_id' => $assets[$name][$no],
              'model_id' => $modelId,
              'unit_no' => $no,
              'active_from' => self::ACTIVE_FROM,
            ]);
          }
        }

        // PLACEHOLDER thresholds: get the real ones from Facility
        $bands = $name === 'Genset'
          ? [0 => 'STANDBY READY']
          : [0 => 'HIGH BACKUP CAPACITY', 60 => 'NORMAL'];

        foreach ($bands as $min => $label) {
          DB::table('utilization_bands')->insertOrIgnore([
            'category_id' => $categoryId,
            'min_pct' => $min,
            'label' => $label,
          ]);
        }
      }
    });
  }

  private function resolveAssets(): array
  {
    $resolved = [];
    $problems = [];

    foreach (self::ASSET_CODES as $category => $units) {
      foreach ($units as $no => $code) {
        $id = $code === '' ? null : DB::table('assets')->where('code', $code)->value('id');
        if (!$id) $problems[] = "{$category} #{$no} ('{$code}')";
        $resolved[$category][$no] = $id;
      }
    }

    if ($problems) {
      throw new RuntimeException('Missing or unknown asset codes: ' . implode(', ', $problems));
    }

    return $resolved;
  }

  private function dashboardItem(string $checklistName, string $itemName, string $criteria): array
  {
    $checklist = Checklist::withTrashed()->firstOrCreate(['name' => $checklistName]);
    DB::table('checklists')->where('id', $checklist->id)->update(['is_hidden' => true]);

    $checkItem = CheckItem::firstOrCreate(['name' => $itemName]);
    $item = ChecklistItem::firstOrCreate(
      ['checklist_id' => $checklist->id, 'item_id' => $checkItem->id, 'criteria' => $criteria],
      ['input_type' => 'number'],
    );

    return [$checklist->id, $item->id];
  }

  private function assertItem(?int $itemId, int $checklistId): void
  {
    if ($itemId === null) return;

    if (!DB::table('checklist_items')->where(['id' => $itemId, 'checklist_id' => $checklistId])->exists()) {
      throw new RuntimeException("checklist_item {$itemId} is not in checklist {$checklistId} on this database.");
    }
  }
}
