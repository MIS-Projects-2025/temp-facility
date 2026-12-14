<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
  public function up(): void
  {
    Schema::create('equipment_units', function (Blueprint $table) {
      $table->foreignId('asset_id')->primary()->constrained('assets');
      $table->foreignId('model_id')->constrained('equipment_models');
      $table->unsignedInteger('unit_no');
      $table->date('active_from');
      $table->date('retired_on')->nullable();
    });
  }

  public function down(): void
  {
    Schema::dropIfExists('equipment_units');
  }
};
