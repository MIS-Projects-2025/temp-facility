<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
  public function up(): void
  {
    Schema::create('utilization_snapshots', function (Blueprint $table) {
      $table->date('week_ending');
      $table->foreignId('category_id')->constrained('equipment_categories');
      $table->decimal('total_capacity', 10, 4);
      $table->decimal('consumption', 10, 4);
      $table->unsignedInteger('running_count')->nullable();
      $table->unsignedInteger('standby_count')->nullable();
      $table->unsignedInteger('total_units');
      $table->primary(['week_ending', 'category_id']);
    });
  }

  public function down(): void
  {
    Schema::dropIfExists('utilization_snapshots');
  }
};
