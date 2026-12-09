/**
 * visualizers.js
 * Renderer untuk tab edukasi Struktur Data & Algoritma:
 * - Graph Tab: Visualisasi Graf Berbobot + Adjacency List interaktif
 * - Tree Tab: Greedy Decision Tree + Dijkstra Shortest-Path Tree (SPT)
 * - Dijkstra Tab: Simulasi Step-by-Step Priority Queue (MinHeap) & Edge Relaxation
 */
(function (global) {
  'use strict';

  function projectToBox(nodes, width, height, pad = 46) {
    const lats = nodes.map((n) => n.lat);
    const lngs = nodes.map((n) => n.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLng = maxLng - minLng || 0.01;
    const spanLat = maxLat - minLat || 0.01;

    const coords = {};
    nodes.forEach((n) => {
      coords[n.id] = {
        x: pad + ((n.lng - minLng) / spanLng) * (width - pad * 2),
        y: pad + ((maxLat - n.lat) / spanLat) * (height - pad * 2)
      };
    });
    return coords;
  }

  /**
   * Tab 2: Graph & Adjacency List Visualizer
   */
  function renderGraphTab(container, graph, state, selectedGraphNodeId, onSelectNode) {
    const nodes = graph.getAllNodes();
    const pos = projectToBox(nodes, 640, 440, 50);

    // Kumpulkan edge yang dilewati rute aktif untuk di-highlight
    const activeEdgePairs = new Set();
    if (state.activeResult && state.activeResult.segments) {
      state.activeResult.segments.forEach((seg) => {
        for (let i = 0; i < (seg.pathNodes || []).length - 1; i++) {
          const a = seg.pathNodes[i];
          const b = seg.pathNodes[i + 1];
          activeEdgePairs.add(`${a}__${b}`);
          activeEdgePairs.add(`${b}__${a}`);
        }
      });
    }

    const activeNodeId = selectedGraphNodeId || (state.start ? state.start.id : nodes[0].id);
    const neighbors = graph.getNeighbors(activeNodeId);

    const edgesSvg = graph.edgeList
      .map((e) => {
        const p1 = pos[e.from];
        const p2 = pos[e.to];
        const isActive = activeEdgePairs.has(`${e.from}__${e.to}`);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        return `
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"
            stroke="${isActive ? '#059669' : '#CBD5E1'}"
            stroke-width="${isActive ? 4.5 : 2.2}" />
          <rect x="${mx - 15}" y="${my - 9}" width="30" height="18" rx="4"
            fill="${isActive ? '#ECFDF5' : '#FFFFFF'}"
            stroke="${isActive ? '#059669' : '#94A3B8'}" stroke-width="1"/>
          <text x="${mx}" y="${my + 3.5}" text-anchor="middle" font-size="10" font-weight="700"
            fill="${isActive ? '#065F46' : '#334155'}">${e.weight.toFixed(1)}</text>
        `;
      })
      .join('');

    const nodesSvg = nodes
      .map((n) => {
        const p = pos[n.id];
        const isInspect = n.id === activeNodeId;
        const isStart = state.start && state.start.id === n.id;
        const isDest = state.destinations.some((d) => d.id === n.id);

        const fill = isInspect ? '#FACC15' : isStart ? '#10B981' : isDest ? '#EC4899' : '#FFFFFF';
        const stroke = isInspect ? '#854D0E' : '#0F172A';
        const textColor = isStart || isDest ? '#FFFFFF' : '#0F172A';

        return `
          <g class="viz-graph-node" data-node="${n.id}" style="cursor:pointer">
            <circle cx="${p.x}" cy="${p.y}" r="${isInspect ? 15 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="${isInspect ? 3 : 2}"/>
            <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="${textColor}">
              ${isStart ? 'A' : ''}
            </text>
            <text x="${p.x}" y="${p.y + 26}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0F172A">${n.short}</text>
          </g>
        `;
      })
      .join('');

    const activeNodeObj = graph.getNode(activeNodeId);
    const adjRows = neighbors
      .map(
        (nb) => `
        <div class="adj-item" data-jump="${nb.to}">
          <div>
            <strong>${graph.getNode(nb.to).name}</strong>
            <div class="muted-small">${nb.road}</div>
          </div>
          <span class="pill-weight">${nb.weight.toFixed(1)} km</span>
        </div>
      `
      )
      .join('');

    container.innerHTML = `
      <div class="viz-grid">
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Graf Jaringan Jalan (Weighted Undirected Graph)</h3>
              <p class="muted-small">|V| = ${nodes.length} simpul, |E| = ${graph.edgeList.length} ruas jalan. Klik simpul untuk melihat Adjacency List-nya.</p>
            </div>
          </div>
          <svg viewBox="0 0 640 440" class="viz-svg">${edgesSvg}${nodesSvg}</svg>
        </div>

        <div class="card">
          <h3>Adjacency List: ${activeNodeObj ? activeNodeObj.name : '-'}</h3>
          <p class="muted-small">Struktur <code>Map&lt;nodeId, Array&lt;{to, weight, road}&gt;&gt;</code> menyimpan tetangga langsung beserta bobot jarak (km).</p>
          <div class="adj-code-box">
            <code>adj.get("${activeNodeId}") // ${neighbors.length} tetangga</code>
          </div>
          <div class="adj-list">${adjRows}</div>
        </div>
      </div>
    `;

    container.querySelectorAll('.viz-graph-node').forEach((el) => {
      el.addEventListener('click', () => onSelectNode(el.getAttribute('data-node')));
    });
    container.querySelectorAll('.adj-item').forEach((el) => {
      el.addEventListener('click', () => onSelectNode(el.getAttribute('data-jump')));
    });
  }

  /**
   * Tab 3: Greedy Decision Tree & Dijkstra Shortest-Path Tree (SPT)
   */
  function renderTreeTab(container, graph, state) {
    const startNode =
      state.start && graph.getNode(state.start.id) ? state.start : graph.getNode('unair_c');
    const sptResult = global.NavApp.Algorithms.dijkstra(graph, startNode.id, null, {
      fullTree: true,
      recordSteps: false
    });

    // Bangun adjacency children dari parent map Dijkstra (SPT)
    const childrenMap = new Map();
    graph.getAllNodes().forEach((n) => childrenMap.set(n.id, []));
    Object.entries(sptResult.prev).forEach(([nodeId, parentId]) => {
      if (parentId && childrenMap.has(parentId)) {
        childrenMap.get(parentId).push(nodeId);
      }
    });

    // Hitung level BFS pada SPT untuk layout hierarki vertikal
    const levels = [];
    const queue = [{ id: startNode.id, depth: 0 }];
    const seen = new Set([startNode.id]);
    while (queue.length > 0) {
      const { id, depth } = queue.shift();
      if (!levels[depth]) levels[depth] = [];
      levels[depth].push(id);
      (childrenMap.get(id) || []).forEach((childId) => {
        if (!seen.has(childId)) {
          seen.add(childId);
          queue.push({ id: childId, depth: depth + 1 });
        }
      });
    }

    const svgW = 680;
    const svgH = Math.max(320, levels.length * 88 + 40);
    const treePos = {};
    levels.forEach((row, depth) => {
      const y = 44 + depth * 82;
      row.forEach((id, idx) => {
        const x = ((idx + 1) / (row.length + 1)) * (svgW - 40) + 20;
        treePos[id] = { x, y };
      });
    });

    let sptEdges = '';
    Object.entries(sptResult.prev).forEach(([nodeId, parentId]) => {
      if (!parentId || !treePos[nodeId] || !treePos[parentId]) return;
      const p1 = treePos[parentId];
      const p2 = treePos[nodeId];
      const edge = graph.getEdge(parentId, nodeId);
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      sptEdges += `
        <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="#2563EB" stroke-width="2.2"/>
        <rect x="${mx - 14}" y="${my - 8}" width="28" height="16" rx="4" fill="#EFF6FF" stroke="#93C5FD"/>
        <text x="${mx}" y="${my + 3.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#1E40AF">${edge ? edge.weight.toFixed(1) : ''}</text>
      `;
    });

    let sptNodes = '';
    Object.entries(treePos).forEach(([id, p]) => {
      const node = graph.getNode(id);
      const d = sptResult.dist[id];
      const isRoot = id === startNode.id;
      sptNodes += `
        <g>
          <rect x="${p.x - 44}" y="${p.y - 18}" width="88" height="36" rx="8"
            fill="${isRoot ? '#FACC15' : '#FFFFFF'}" stroke="${isRoot ? '#854D0E' : '#1E293B'}" stroke-width="2"/>
          <text x="${p.x}" y="${p.y - 2}" text-anchor="middle" font-size="10" font-weight="800" fill="#0F172A">${node.short}</text>
          <text x="${p.x}" y="${p.y + 11}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#475569">d = ${d.toFixed(1)} km</text>
        </g>
      `;
    });

    // Greedy Decision Tree trace
    const greedyResult = state.greedyResult;
    let greedyHtml = `
      <div class="empty-box">
        Pilih minimal 1 titik awal dan 2 titik tujuan lalu jalankan rute pada tab <strong>Simulasi Navigasi</strong> untuk melihat pohon keputusan Greedy Algorithm.
      </div>
    `;

    if (greedyResult && greedyResult.decisionSteps && greedyResult.decisionSteps.length > 0) {
      greedyHtml = greedyResult.decisionSteps
        .map((st) => {
          const branches = st.candidates
            .map(
              (c) => `
              <div class="decision-branch ${c.isChosen ? 'chosen' : ''}">
                <span class="branch-target">${c.target.name}</span>
                <span class="branch-dist">${c.distanceKm.toFixed(2)} km</span>
                ${c.isChosen ? '<span class="branch-tag">TERDEKAT ✓</span>' : ''}
              </div>
            `
            )
            .join('');
          return `
            <div class="decision-step-card">
              <div class="decision-step-head">
                <span class="step-badge">Langkah ${st.step}</span>
                <span>Posisi saat ini: <strong>${st.from.name}</strong></span>
              </div>
              <div class="decision-branches">${branches}</div>
            </div>
          `;
        })
        .join('');
    }

    container.innerHTML = `
      <div class="viz-grid">
        <div class="card">
          <h3>Pohon Keputusan Greedy (Nearest Neighbor)</h3>
          <p class="muted-small">Pada setiap langkah, algoritma mengevaluasi jarak dari posisi saat ini ke semua tujuan yang belum dikunjungi, lalu memilih cabang minimum.</p>
          <div class="decision-tree-list">${greedyHtml}</div>
        </div>

        <div class="card">
          <h3>Shortest-Path Tree (SPT) — Akar: ${startNode.name}</h3>
          <p class="muted-small">Hasil pohon lintasan terpendek Dijkstra dari <strong>${startNode.name}</strong> ke seluruh simpul jaringan jalan.</p>
          <svg viewBox="0 0 ${svgW} ${svgH}" class="viz-svg">${sptEdges}${sptNodes}</svg>
        </div>
      </div>
    `;
  }

  /**
   * Tab 4: Step-by-Step Dijkstra Visualizer
   */
  function renderDijkstraTab(container, graph, state, dijkstraUiState, onUpdateDijkstraUi) {
    const nodes = graph.getAllNodes();
    const srcId = dijkstraUiState.sourceId || (state.start ? state.start.id : nodes[0].id);
    const dstId =
      dijkstraUiState.targetId ||
      (state.destinations[0] ? state.destinations[0].id : nodes[nodes.length - 1].id);

    const trace = global.NavApp.Algorithms.dijkstra(graph, srcId, dstId, {
      fullTree: false,
      recordSteps: true
    });

    const totalSteps = trace.steps.length;
    const stepIdx = Math.max(0, Math.min(dijkstraUiState.stepIndex || 0, Math.max(0, totalSteps - 1)));
    const currentStep = trace.steps[stepIdx] || null;

    const nodeOptions = (selected) =>
      nodes
        .map((n) => `<option value="${n.id}" ${n.id === selected ? 'selected' : ''}>${n.name}</option>`)
        .join('');

    const heapItemsHtml =
      currentStep && currentStep.heapSnapshot.length > 0
        ? currentStep.heapSnapshot
            .map(
              (item) =>
                `<span class="heap-pill">${graph.getNode(item.id).short}: ${item.priority.toFixed(1)}</span>`
            )
            .join('')
        : '<span class="muted-small">(Heap kosong)</span>';

    const relaxRows =
      currentStep && currentStep.relaxations.length > 0
        ? currentStep.relaxations
            .map((r) => {
              const oldTxt = r.oldDist === Infinity ? '∞' : r.oldDist.toFixed(1);
              return `
                <tr class="${r.improved ? 'row-improved' : ''}">
                  <td>${graph.getNode(r.from).short} → ${graph.getNode(r.to).short}</td>
                  <td>${r.weight.toFixed(1)} km <span class="muted-small">(${r.road})</span></td>
                  <td>${oldTxt} → <strong>${r.newDist.toFixed(1)}</strong></td>
                  <td>${r.improved ? '<span class="badge-ok">Diperbarui</span>' : '<span class="badge-skip">Abaikan</span>'}</td>
                </tr>
              `;
            })
            .join('')
        : '<tr><td colspan="4" class="muted-small">Simpul tujuan tercapai atau tidak ada relaksasi tetangga.</td></tr>';

    const distRows = nodes
      .map((n) => {
        const d = currentStep ? currentStep.distSnapshot[n.id] : Infinity;
        const p = currentStep ? currentStep.prevSnapshot[n.id] : null;
        const isCurrent = currentStep && currentStep.current === n.id;
        const isVisited = currentStep && currentStep.visited.includes(n.id);
        return `
          <tr class="${isCurrent ? 'row-current' : isVisited ? 'row-visited' : ''}">
            <td><strong>${n.short}</strong></td>
            <td>${d === Infinity ? '∞' : d.toFixed(1) + ' km'}</td>
            <td>${p ? graph.getNode(p).short : '—'}</td>
            <td>${isCurrent ? 'Diproses' : isVisited ? 'Selesai' : 'Menunggu'}</td>
          </tr>
        `;
      })
      .join('');

    const pathText =
      trace.path.length > 0
        ? trace.path.map((id) => graph.getNode(id).short).join(' → ')
        : 'Tidak terjangkau';

    container.innerHTML = `
      <div class="dijkstra-toolbar card">
        <div class="dijkstra-pickers">
          <label>Titik Asal
            <select id="dijk-src">${nodeOptions(srcId)}</select>
          </label>
          <label>Titik Tujuan
            <select id="dijk-dst">${nodeOptions(dstId)}</select>
          </label>
          <div class="dijkstra-summary-pill">
            Jarak Terpendek: <strong>${trace.distance === Infinity ? '∞' : trace.distance.toFixed(2) + ' km'}</strong>
            <span>(${pathText})</span>
          </div>
        </div>
        <div class="dijkstra-controls">
          <button class="btn btn-outline" id="dijk-prev" ${stepIdx <= 0 ? 'disabled' : ''}>◀ Sebelumnya</button>
          <span class="step-counter">Langkah ${totalSteps ? stepIdx + 1 : 0} / ${totalSteps}</span>
          <button class="btn btn-primary" id="dijk-next" ${stepIdx >= totalSteps - 1 ? 'disabled' : ''}>Berikutnya ▶</button>
          <button class="btn btn-outline" id="dijk-reset">Awal</button>
        </div>
      </div>

      <div class="viz-grid">
        <div class="card">
          <h3>Simpul Aktif & Relaksasi Sisi (Edge Relaxation)</h3>
          <p class="muted-small">
            Pop dari Min-Heap: <strong>${currentStep ? graph.getNode(currentStep.current).name : '-'}</strong>
            (jarak kumulatif: <strong>${currentStep ? currentStep.currentDist.toFixed(1) : '-'} km</strong>)
          </p>
          <div class="heap-box">
            <div class="heap-title">Isi Priority Queue (Min-Heap) setelah langkah ini:</div>
            <div class="heap-items">${heapItemsHtml}</div>
          </div>
          <table class="data-table">
            <thead>
              <tr><th>Ruas</th><th>Bobot</th><th>dist[v]</th><th>Aksi</th></tr>
            </thead>
            <tbody>${relaxRows}</tbody>
          </table>
        </div>

        <div class="card">
          <h3>Tabel Jarak (<code>dist[]</code>) & Parent (<code>prev[]</code>)</h3>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th>Simpul</th><th>dist[]</th><th>prev[]</th><th>Status</th></tr>
              </thead>
              <tbody>${distRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#dijk-src').addEventListener('change', (e) => {
      onUpdateDijkstraUi({ sourceId: e.target.value, targetId: dstId, stepIndex: 0 });
    });
    container.querySelector('#dijk-dst').addEventListener('change', (e) => {
      onUpdateDijkstraUi({ sourceId: srcId, targetId: e.target.value, stepIndex: 0 });
    });
    container.querySelector('#dijk-prev').addEventListener('click', () => {
      onUpdateDijkstraUi({ sourceId: srcId, targetId: dstId, stepIndex: Math.max(0, stepIdx - 1) });
    });
    container.querySelector('#dijk-next').addEventListener('click', () => {
      onUpdateDijkstraUi({ sourceId: srcId, targetId: dstId, stepIndex: Math.min(totalSteps - 1, stepIdx + 1) });
    });
    container.querySelector('#dijk-reset').addEventListener('click', () => {
      onUpdateDijkstraUi({ sourceId: srcId, targetId: dstId, stepIndex: 0 });
    });
  }

  global.NavApp = global.NavApp || {};
  global.NavApp.Visualizers = {
    renderGraphTab,
    renderTreeTab,
    renderDijkstraTab
  };
})(window);
