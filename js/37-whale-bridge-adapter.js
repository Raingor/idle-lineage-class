/*
 * Classic Whale Bridge adapter (frontend integration seam).
 *
 * Purpose
 *   Isolate the optional bridge to the authoritative L1JGO-Whale server so the
 *   existing Classic single-player client keeps working unchanged while the
 *   mainline browser bridge is being built.
 *
 * What this file is NOT
 *   - It never fabricates game state, never returns fake success and never
 *     simulates combat/economy/saves. If no transport is attached every call
 *     resolves to { ok:false, unavailable:true, bridge:'absent' }.
 *   - It does not replace or monkey-patch the existing local save/gameplay
 *     code. The mainline Whale integration decides when (and which methods)
 *     to route through window.whaleBridge.
 *
 * Transport contract
 *   The host page / parallel bridge line injects:
 *       window.whaleBridge = {
 *         invoke(method, payload) => Promise<{ ok:boolean, ... }>, // required
 *         on(event, handler) => void | (() => void)                 // optional
 *       }
 *   Method names and payloads are listed in METHODS / docs/whale-bridge-contract.md.
 *   Until then window.ClassicWhaleBridge.status().attached === false.
 */
(function () {
  'use strict';

  var PROTOCOL = 'classic-whale-bridge-adapter/v1';

  // One entry per gameplay domain the mainline bridge is expected to serve.
  var METHODS = Object.freeze([
    'login',            // { account?, password?, token? } -> { ok, session, characterSlots[] }
    'listCharacters',   // { session } -> { ok, characters[] }
    'createCharacter',  // { session, slot, name, cls, gender, stats } -> { ok, character }
    'selectCharacter',  // { session, slot } -> { ok, character }
    'moveTo',           // { session, x, y, map } -> { ok, character:{x,y,map} }
    'interactNpc',      // { session, npcId, action? } -> { ok, npc, dialog? }
    'attackMob',        // { session, mobUid } -> { ok, combatEvent }
    'castSkill',        // { session, skillId, targetUid? } -> { ok, mp, damage, effects[] }
    'pickUpDrop',       // { session, dropUid } -> { ok, item }
    'saveGame'          // { session } -> { ok, savedAt }
  ]);

  function getTransport() {
    var t = window.whaleBridge;
    return (t && typeof t.invoke === 'function') ? t : null;
  }

  function invoke(method, payload) {
    var t = getTransport();
    if (!t) {
      return Promise.resolve({
        ok: false,
        unavailable: true,
        bridge: 'absent',
        reason: 'whale-bridge-not-attached',
        method: method
      });
    }
    try {
      return Promise.resolve(t.invoke(method, payload || {})).then(function (res) {
        if (!res || typeof res !== 'object') {
          return { ok: false, bridge: 'invalid-response', method: method };
        }
        return res;
      }).catch(function (err) {
        return { ok: false, bridge: 'error', method: method, error: String((err && err.message) || err) };
      });
    } catch (err) {
      return Promise.resolve({ ok: false, bridge: 'error', method: method, error: String((err && err.message) || err) });
    }
  }

  var api = {
    version: 1,
    protocol: PROTOCOL,
    methods: METHODS,
    isAttached: function () { return !!getTransport(); },
    status: function () {
      var t = getTransport();
      return { attached: !!t, protocol: PROTOCOL, mode: t ? 'bridge' : 'local-save' };
    },
    invoke: invoke,
    on: function (event, handler) {
      var t = getTransport();
      if (t && typeof t.on === 'function') return t.on(event, handler);
      return null;
    }
  };
  METHODS.forEach(function (name) {
    api[name] = function (payload) { return invoke(name, payload); };
  });

  window.ClassicWhaleBridge = Object.freeze(api);
})();
