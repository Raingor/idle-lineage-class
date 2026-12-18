/*
 * Classic × Whale bridge mode — remote players (other player entities).
 *
 * Scope: mapping a Whale `kind:"player"` entity (never the local self) to the
 * existing Classic class sprite set (assets/classanim). Self rendering, HUD,
 * nameplate CSS and NPC/monster pools live elsewhere and are not touched here.
 *
 * Field truth (L1JGO-Whale internal/handler/broadcast.go SendPutObject –
 * S_OtherCharPacks for another player, verified live over /ws):
 *   id, x, y, gfx, weapon, heading, name, title, clanName, status, lawful,
 *   light, moveSpeed.
 * There is NO classType, NO sex and NO hp on another player's packet.
 *
 * `gfx` is PlayerGfx(p) = TempCharGfx > 0 ? TempCharGfx : ClassID
 * (internal/handler/polymorph.go). For an un-transformed character gfx is the
 * ClassID Whale assigns at creation from its own authoritative table
 * scripts/character/creation.lua (male_gfx / female_gfx per classType):
 *
 *   0 王族  male 0     female 1
 *   1 騎士  male 61    female 48
 *   2 妖精  male 138   female 37
 *   3 法師  male 734   female 1186
 *   4 黑暗妖精 male 2786 female 2796
 *   5 龍騎士 male 6658  female 6661
 *   6 幻術士 male 6671  female 6650
 *
 * So class+sex (hence the Classic avatar folder) is recoverable from gfx
 * without guessing. Class 7 (戰士) has no row in Whale's creation.lua and no
 * creatable character in this server, so it is intentionally not mapped.
 *
 * Not mapped on purpose (reported as explicit "unmapped", never substituted):
 *   - polymorph gfx (TempCharGfx > 0): a polymorph id, not a class gfx.
 *   - Whale GM `.class` command ClassID values differ from creation.lua
 *     (internal/handler/gmcommand.go); characters altered that way carry a
 *     gfx outside this table and stay unmapped instead of showing a wrong class.
 */
(function () {
  'use strict';
  if (window.WBRemotePlayers) return;

  // Classic avatar folder per classType + sex (same names as js/38 CLASS_AVATAR).
  var AVATAR = {
    0: ['王子', '公主'], 1: ['男騎士', '女騎士'], 2: ['男妖精', '女妖精'], 3: ['男法師', '女法師'],
    4: ['男黑暗妖精', '女黑暗妖精'], 5: ['男龍騎士', '女龍騎士'], 6: ['男幻術士', '女幻術士']
  };
  // Classic's own CLASS_ANIM_SETS fallback weapon per class (js/09, same as js/38 CLASS_WPN).
  var WPN = { 0: 'sword1', 1: 'sword1', 2: 'sword1', 3: 'wand', 4: 'dagger', 5: 'sword1', 6: 'wand' };

  // Whale scripts/character/creation.lua CLASS_DATA → [classType, sex].
  var GFX = {
    0: [0, 0], 1: [0, 1],
    61: [1, 0], 48: [1, 1],
    138: [2, 0], 37: [2, 1],
    734: [3, 0], 1186: [3, 1],
    2786: [4, 0], 2796: [4, 1],
    6658: [5, 0], 6661: [5, 1],
    6671: [6, 0], 6650: [6, 1]
  };

  function classAt(gfx) {
    var p = GFX[gfx];
    if (!p) return null;
    return { classType: p[0], sex: p[1], avatar: AVATAR[p[0]][p[1]], wpn: WPN[p[0]] };
  }

  function manifestHasAvatar(avatar, wpn) {
    if (typeof ANIM_MANIFEST === 'undefined' || !ANIM_MANIFEST) return true;
    // 8 direction folders: base, 2, F, d3..d7 (js/38 CLASS_DIR_SUFFIX).
    // Manifest keys are weapon-prefixed: <wpn>_idle_ / <wpn>_walk_ ...
    var dirs = ['', '2', 'F', 'd3', 'd4', 'd5', 'd6', 'd7'];
    for (var i = 0; i < dirs.length; i++) {
      var e = ANIM_MANIFEST['assets/classanim/' + avatar + dirs[i]];
      if (!e || !(e[wpn + '_idle_'] > 0) || !(e[wpn + '_walk_'] > 0)) return false;
    }
    return true;
  }

  // Desc consumed by js/38 initRt/framesFor/startAnim for a remote player.
  // `remote: true` + `entityId` make framesFor read this entity's own live
  // heading instead of the local self heading.
  function resolve(e) {
    var gfx = Number(e && e.gfx);
    if (!isFinite(gfx)) gfx = 0;
    var c = classAt(gfx);
    if (c && manifestHasAvatar(c.avatar, c.wpn)) {
      return {
        type: 'class', remote: true, entityId: e.id,
        avatar: c.avatar, wpn: c.wpn, classType: c.classType, sex: c.sex,
        heading: Number(e.heading) || 0,
        name: (e && e.name) || '', gfx: gfx
      };
    }
    return {
      type: 'missing', name: (e && e.name) || '', gfx: gfx,
      reason: c ? 'player_avatar_assets_missing' : 'player_gfx_not_mapped',
      path: 'assets/classanim/',
      short: '玩家 gfx ' + gfx + ' 未對應'
    };
  }

  window.WBRemotePlayers = Object.freeze({
    version: 1,
    GFX: GFX, AVATAR: AVATAR, WPN: WPN,
    classAt: classAt,
    resolve: resolve
  });
})();
