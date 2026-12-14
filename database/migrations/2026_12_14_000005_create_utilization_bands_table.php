<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
  public function up(): void
  {
    Schema::create('utilization_bands', function (Blueprint $table) {
      $table->foreignId('category_id')->constrained('equipment_categories');
      $table->decimal('min_pct', 5, 2);
      $table->string('label', 50);
      $table->primary(['category_id', 'min_pct']);
    });
  }

  public function down(): void
  {
    Schema::dropIfExists('utilization_bands');
  }
};
