<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
  public function up(): void
  {
    Schema::create('equipment_models', function (Blueprint $table) {
      $table->id();
      $table->foreignId('category_id')->constrained('equipment_categories');
      $table->string('name', 100);
      $table->decimal('rated_capacity', 10, 4);
      $table->unique(['category_id', 'name']);
    });
  }

  public function down(): void
  {
    Schema::dropIfExists('equipment_models');
  }
};
