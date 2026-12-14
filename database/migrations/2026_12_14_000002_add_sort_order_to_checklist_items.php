<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

// database/migrations/2026_12_14_000002_add_sort_order_to_checklist_items.php
return new class extends Migration {
    public function up(): void
    {
        Schema::table('checklist_items', function (Blueprint $table) {
            $table->unsignedInteger('sort_order')->default(0)->after('item_id');
            $table->index(['checklist_id', 'sort_order'], 'idx_ci_checklist_sort');
        });

        // Backfill with today's list order (by id). The self-assignment of modified_at
        // stops ON UPDATE CURRENT_TIMESTAMP from touching every row.
        DB::statement('
      UPDATE checklist_items ci
      JOIN (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY checklist_id ORDER BY id) AS rn
        FROM checklist_items
      ) t ON t.id = ci.id
      SET ci.sort_order = t.rn, ci.modified_at = ci.modified_at
    ');
    }

    public function down(): void
    {
        Schema::table('checklist_items', function (Blueprint $table) {
            $table->dropIndex('idx_ci_checklist_sort');
            $table->dropColumn('sort_order');
        });
    }
};
