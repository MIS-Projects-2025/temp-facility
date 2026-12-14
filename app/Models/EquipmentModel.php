<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EquipmentModel extends Model
{
  protected $table = 'equipment_models';
  public $timestamps = false;
  protected $fillable = ['rated_capacity'];
}
