<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Checklist extends Model
{
  use SoftDeletes;

  protected $table = 'checklists';
  public $timestamps = false;
  protected $fillable = [
    'name',
    'description',
    'instruction',
    'form_control_no',
    'modified_by',
  ];

  protected $casts = [
    'created_at' => 'datetime',
    'modified_at' => 'datetime',
  ];

  public function checklistItems()
  {
    return $this->hasMany(ChecklistItem::class, 'checklist_id', 'id')
      ->orderBy('sort_order')
      ->orderBy('id');
  }

  public function items()
  {
    return $this->hasManyThrough(
      CheckItem::class,       // Target model
      ChecklistItem::class,   // Intermediate model
      'checklist_id',         // Foreign key on ChecklistItem
      'id',                   // Foreign key on CheckItem
      'id',                   // Local key on Checklist
      'item_id'               // Local key on ChecklistItem
    );
  }
}
