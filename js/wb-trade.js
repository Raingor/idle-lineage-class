// Player controls are mounted only by the connected bridge's NPC dialog.
(function () {
  'use strict';
  const labels = { buy: '購買', sell: '賣出', deposit: '存入', withdraw: '領出' };
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function button(parent, text, fn) {
    const b = add(parent, 'button', text);
    b.type = 'button'; b.className = 'wb-gold'; b.onclick = fn;
    return b;
  }
  function attach(dialog, npcId, htmlId) {
    const world = window.__whaleMode;
    const npc = world?.entities?.[npcId];
    const storage = htmlId === 'storage';
    if (!npc || (!storage && !npc.merchant) || dialog.querySelector('#wb-trade')) return;
    const root = document.createElement('section');
    root.id = 'wb-trade';
    root.setAttribute('aria-label', storage ? '倉庫操作' : '商店操作');
    dialog.querySelector('.wb-dlg-body')?.before(root);
    if (!root.isConnected) return;
    const nav = add(root, 'div', '');
    const status = add(root, 'p', ''); status.setAttribute('role', 'status');
    const list = add(root, 'div', '');
    const rpc = window.ClassicWhaleBridge.invoke.bind(window.ClassicWhaleBridge);
    let busy = false;
    function lock(value) {
      busy = value;
      root.querySelectorAll('button,input').forEach(el => { el.disabled = value; });
    }
    const current = () => root.isConnected && world.inWorld && world.entities[npcId] === npc;
    const balance = () => Object.values(world.inventory || {}).find(it => /^金幣/.test(it.name))?.count ?? 0;
    async function open(kind, note = '') {
      if (busy || !current()) return;
      lock(true); list.replaceChildren(); status.textContent = note + ' 讀取中…';
      const reply = await rpc('interactNpc', {npcId, action: storage ? 'retrieve' : kind});
      if (!current()) {
        const activeDialog=document.querySelector('#wb-dialog');
        if(activeDialog&&world.inWorld&&world.entities[npcId]===npc){
          if(!activeDialog.querySelector('#wb-trade')) attach(activeDialog,npcId,reply.dialog?.htmlId||htmlId);
          const activeStatus=activeDialog.querySelector('#wb-trade [role="status"]');
          if(activeStatus) activeStatus.textContent=note+(reply.dialog?.htmlId==='nosell'?' 目前沒有可交易的物品。':' 未取得清單，請靠近後再試。');
        }
        return;
      }
      lock(false);
      const offer = reply.list;
      if (!reply.ok || !offer || offer.kind !== (storage ? 'warehouse' : kind) || Number(npcId) !== offer.npcId) {
        status.textContent = note + (reply.dialog?.htmlId === 'nosell' ? ' 目前沒有可交易的物品。' : ' 未取得清單，請靠近後再試。');
        return;
      }
      const rows = kind === 'deposit' ? Object.values(world.inventory || {}).filter(it => !it.equipped).map(it => ({...it,id:it.objectId})) : (offer.items || []);
      status.textContent = note + ` 持有 ${balance()} 金幣` + (kind === 'withdraw' ? ` · 每筆領取費 ${offer.fee} 金幣` : '');
      if (!rows.length) add(list, 'p', '目前沒有物品。');
      for (const row of rows) {
        const it = kind === 'sell' ? world.inventory?.[row.id] : row;
        if (!it || it.equipped) continue;
        const line = add(list, 'div', ''); line.className = 'wb-row';
        const title = it.name + (row.price != null ? ` · 單價 ${row.price} 金幣` : '') + (it.count != null ? ` · 持有 ${it.count}` : '');
        add(line, 'span', title);
        const qty = add(line, 'input', ''); qty.type = 'number'; qty.min = '1'; qty.max = String(it.count ?? 2147483647); qty.value = '1'; qty.setAttribute('aria-label', it.name + ' 數量');
        button(line, labels[kind], async () => {
          if (busy || !current() || !qty.reportValidity() || !Number.isInteger(qty.valueAsNumber)) return;
          const quantity = qty.valueAsNumber;
          const cost = kind === 'withdraw' ? `（領取費 ${offer.fee} 金幣）` : kind === 'buy' ? '（另計稅金，依伺服器結算）' : '';
          if (!confirm(`確認${labels[kind]} ${title} × ${quantity} ${cost}？`)) return;
          lock(true);
          const before = balance();
          const res = await rpc('buySell', {npcId, kind, id:row.id, quantity});
          if (!current()) return;
          lock(false);
          const changed = res.ok && res.events?.some(e => ['itemAdd','itemCount','itemRemove'].includes(e.event));
          await open(kind, changed ? `背包已更新，金幣 ${before} → ${balance()}。` : '未確認交易結果，請核對清單。');
        });
      }
    }
    for (const kind of storage ? ['deposit','withdraw'] : ['buy','sell']) button(nav,labels[kind],()=>open(kind));
  }
  window.WBTrade = {attach};
})();
