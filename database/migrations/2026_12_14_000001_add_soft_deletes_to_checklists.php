<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

// database/migrations/2026_12_14_000001_add_soft_deletes_to_checklists.php
return new class extends Migration {
    public function up(): void
    {
        Schema::table('checklists', function (Blueprint $table) {
            $table->timestamp('deleted_at')->nullable();
            $table->dropUnique('name_UNIQUE');
        });

        // MySQL has no partial unique index. This virtual column is NULL for deleted rows,
        // so a name stays unique among live checklists but can be reused after deletion.
        DB::statement("ALTER TABLE checklists
      ADD COLUMN active_name VARCHAR(255)
      GENERATED ALWAYS AS (IF(deleted_at IS NULL, name, NULL)) VIRTUAL");
        DB::statement("ALTER TABLE checklists ADD UNIQUE INDEX uq_checklists_active_name (active_name)");
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE checklists DROP INDEX uq_checklists_active_name");
        DB::statement("ALTER TABLE checklists DROP COLUMN active_name");
        Schema::table('checklists', function (Blueprint $table) {
            $table->dropColumn('deleted_at');
            $table->unique('name', 'name_UNIQUE');
        });
    }
};
