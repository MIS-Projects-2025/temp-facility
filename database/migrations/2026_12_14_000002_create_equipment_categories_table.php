<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
  public function up(): void
  {
    Schema::create('equipment_categories', function (Blueprint $table) {
      $table->id();
      $table->string('name', 50)->unique();
      $table->string('capacity_unit', 10);
      $table->foreignId('checklist_id')->constrained('checklists');
      $table->foreignId('status_item_id')->nullable()->constrained('checklist_items');
      $table->foreignId('load_item_id')->nullable()->constrained('checklist_items');
      $table->enum('load_method', ['percent', 'flow_lps', 'full_when_on', 'total_reading']);
    });
  }

  public function down(): void
  {
    Schema::dropIfExists('equipment_categories');
  }
};
