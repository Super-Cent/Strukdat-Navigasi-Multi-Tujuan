/**
 * algorithms.js
 * Implementasi struktur data dan algoritma inti:
 * 1. MinHeap (Priority Queue) berbasis binary heap array
 * 2. RoadGraph (Adjacency List berbobot tak berarah)
 * 3. Algoritma Dijkstra + pelacakan langkah (step trace) & Shortest-Path Tree
 * 4. Mode Rute 1: Sesuai Urutan (Sequential)
 * 5. Mode Rute 2: Otomatis (Greedy Nearest Neighbor Algorithm)
 * 6. Haversine Formula untuk jarak geografis di Mode Peta Bebas
 */
(function (global) {
  'use strict';

  /**
   * Binary Min-Heap untuk Priority Queue pada Algoritma Dijkstra.
   * Setiap elemen berupa { id: string, priority: number }.
   */
  class MinHeap {
    constructor() {
      this.heap = [];
    }

    size() {
      return this.heap.length;
    }

    isEmpty() {
      return this.heap.length === 0;
    }

    push(item) {
      this.heap.push(item);
      this._bubbleUp(this.heap.length - 1);
    }

    pop() {
      if (this.heap.length === 0) return null;
      const min = this.heap[0];
      const last = this.heap.pop();
      if (this.heap.length > 0) {
        this.heap[0] = last;
        this._sinkDown(0);
      }
      return min;
    }

    _bubbleUp(index) {
      while (index > 0) {
        const parentIdx = Math.floor((index - 1) / 2);
        if (this.heap[index].priority >= this.heap[parentIdx].priority) break;
        const temp = this.heap[index];
        this.heap[index] = this.heap[parentIdx];
        this.heap[parentIdx] = temp;
        index = parentIdx;
      }
    }

    _sinkDown(index) {
      const length = this.heap.length;
      while (true) {
        const left = 2 * index + 1;
        const right = 2 * index + 2;
        let smallest = index;

        if (left < length && this.heap[left].priority < this.heap[smallest].priority) {
          smallest = left;
        }
        if (right < length && this.heap[right].priority < this.heap[smallest].priority) {
          smallest = right;
        }
        if (smallest === index) break;

        const temp = this.heap[index];
        this.heap[index] = this.heap[smallest];
        this.heap[smallest] = temp;
        index = smallest;
      }
    }

    toSortedArray() {
      return [...this.heap].sort((a, b) => a.priority - b.priority);
    }
  }

  /**
   * Representasi Graf Berbobot menggunakan Adjacency List.
   */
  class RoadGraph {
    constructor(nodes, edges) {
      this.nodes = new Map();
      this.adj = new Map();
      this.edgeList = [];

      nodes.forEach((node) => {
        this.nodes.set(node.id, { ...node });
        this.adj.set(node.id, []);
      });

      edges.forEach((edge) => {
        this.addUndirectedEdge(edge.from, edge.to, edge.weight, edge.road);
      });
    }

    addUndirectedEdge(from, to, weight, road) {
      if (!this.adj.has(from) || !this.adj.has(to)) return;
      this.adj.get(from).push({ to, weight, road });
      this.adj.get(to).push({ to: from, weight, road });
      this.edgeList.push({ from, to, weight, road });
    }

    getNode(id) {
      return this.nodes.get(id) || null;
    }

    getAllNodes() {
      return Array.from(this.nodes.values());
    }

    getNeighbors(id) {
      return this.adj.get(id) || [];
    }

    getEdge(from, to) {
      const neighbors = this.getNeighbors(from);
      return neighbors.find((n) => n.to === to) || null;
    }
  }

  /**
   * Menghitung jarak permukaan bumi antara dua koordinat GPS (km)
   * menggunakan rumus Haversine (R = 6371 km).
   */
  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(2));
  }

  /**
   * Algoritma Dijkstra menggunakan MinHeap Priority Queue.
   * Mengembalikan jarak terpendek, jalur node, daftar ruas jalan,
   * Shortest-Path Tree (prev), serta log langkah (steps) untuk visualisasi.
   */
  function dijkstra(graph, startId, targetId = null, options = {}) {
    const fullTree = Boolean(options.fullTree);
    const recordSteps = options.recordSteps !== false;

    const dist = {};
    const prev = {};
    const visited = new Set();
    const steps = [];

    for (const node of graph.getAllNodes()) {
      dist[node.id] = Infinity;
      prev[node.id] = null;
    }

    if (!graph.getNode(startId)) {
      return { distance: Infinity, path: [], edges: [], dist, prev, steps };
    }

    dist[startId] = 0;
    const pq = new MinHeap();
    pq.push({ id: startId, priority: 0 });

    let stepIndex = 0;
    while (!pq.isEmpty()) {
      const currentItem = pq.pop();
      const u = currentItem.id;

      // Abaikan entri usang di heap (lazy deletion)
      if (visited.has(u)) continue;
      visited.add(u);

      const relaxations = [];

      if (!fullTree && targetId && u === targetId) {
        if (recordSteps) {
          steps.push({
            stepIndex: ++stepIndex,
            current: u,
            currentDist: dist[u],
            reachedTarget: true,
            visited: Array.from(visited),
            relaxations: [],
            distSnapshot: { ...dist },
            prevSnapshot: { ...prev },
            heapSnapshot: pq.toSortedArray()
          });
        }
        break;
      }

      const neighbors = graph.getNeighbors(u);
      for (const edge of neighbors) {
        const v = edge.to;
        if (visited.has(v)) continue;

        const candidateDist = Number((dist[u] + edge.weight).toFixed(4));
        const improved = candidateDist < dist[v];

        relaxations.push({
          from: u,
          to: v,
          weight: edge.weight,
          road: edge.road,
          oldDist: dist[v],
          newDist: candidateDist,
          improved
        });

        if (improved) {
          dist[v] = candidateDist;
          prev[v] = u;
          pq.push({ id: v, priority: candidateDist });
        }
      }

      if (recordSteps) {
        steps.push({
          stepIndex: ++stepIndex,
          current: u,
          currentDist: dist[u],
          reachedTarget: targetId ? u === targetId : false,
          visited: Array.from(visited),
          relaxations,
          distSnapshot: { ...dist },
          prevSnapshot: { ...prev },
          heapSnapshot: pq.toSortedArray()
        });
      }
    }

    const path = [];
    const edges = [];
    if (targetId && dist[targetId] < Infinity) {
      let cursor = targetId;
      while (cursor !== null) {
        path.unshift(cursor);
        cursor = prev[cursor];
      }
      for (let i = 0; i < path.length - 1; i++) {
        const edgeInfo = graph.getEdge(path[i], path[i + 1]);
        edges.push({
          from: path[i],
          to: path[i + 1],
          weight: edgeInfo ? edgeInfo.weight : 0,
          road: edgeInfo ? edgeInfo.road : ''
        });
      }
    }

    return {
      distance: targetId ? Number((dist[targetId] ?? Infinity).toFixed(2)) : 0,
      path,
      edges,
      dist,
      prev,
      steps
    };
  }

  /**
   * Mode 1: Sesuai Urutan (Sequential).
   * Mengunjungi titik tujuan persis sesuai urutan yang dimasukkan pengguna.
   *
   * @param {Object} start - titik awal { id, name, lat, lng }
   * @param {Array} destinations - array titik tujuan sesuai urutan input user
   * @param {Function} routeResolver - async/sync (fromStop, toStop) => { distanceKm, pathNodes, coordinates, viaText }
   */
  async function solveSequential(start, destinations, routeResolver) {
    const sequence = [start, ...destinations];
    const segments = [];
    let totalDistanceKm = 0;

    for (let i = 0; i < sequence.length - 1; i++) {
      const fromStop = sequence[i];
      const toStop = sequence[i + 1];
      const leg = await routeResolver(fromStop, toStop);

      const distanceKm = Number((leg.distanceKm || 0).toFixed(2));
      totalDistanceKm = Number((totalDistanceKm + distanceKm).toFixed(2));

      segments.push({
        legIndex: i + 1,
        from: fromStop,
        to: toStop,
        distanceKm,
        pathNodes: leg.pathNodes || [fromStop.id, toStop.id],
        coordinates: leg.coordinates || [
          [fromStop.lng, fromStop.lat],
          [toStop.lng, toStop.lat]
        ],
        viaText: leg.viaText || `${fromStop.name} → ${toStop.name}`,
        roadNames: leg.roadNames || []
      });
    }

    return {
      mode: 'sequential',
      modeLabel: 'Sesuai Urutan',
      order: sequence,
      segments,
      totalDistanceKm
    };
  }

  /**
   * Mode 2: Otomatis (Greedy Nearest Neighbor Algorithm).
   * Mengabaikan urutan input pengguna. Dari posisi saat ini, selalu memilih
   * titik tujuan yang belum dikunjungi dengan jarak paling dekat lebih dulu,
   * lalu mengulanginya hingga semua titik tujuan dikunjungi.
   */
  async function solveGreedy(start, destinations, routeResolver) {
    const unvisited = [...destinations];
    const order = [start];
    const segments = [];
    const decisionSteps = [];
    let totalDistanceKm = 0;
    let current = start;
    let stepNum = 0;

    while (unvisited.length > 0) {
      stepNum += 1;
      const candidateResults = [];

      // Evaluasi jarak dari posisi saat ini ke seluruh titik tujuan yang tersisa
      for (let i = 0; i < unvisited.length; i++) {
        const candidate = unvisited[i];
        const leg = await routeResolver(current, candidate);
        candidateResults.push({
          indexInUnvisited: i,
          target: candidate,
          leg,
          distanceKm: Number((leg.distanceKm || 0).toFixed(2))
        });
      }

      // Pilih kandidat dengan jarak terpendek (Greedy choice)
      let best = candidateResults[0];
      for (let i = 1; i < candidateResults.length; i++) {
        if (candidateResults[i].distanceKm < best.distanceKm) {
          best = candidateResults[i];
        }
      }

      decisionSteps.push({
        step: stepNum,
        from: current,
        chosen: best.target,
        chosenDistanceKm: best.distanceKm,
        candidates: candidateResults.map((c) => ({
          target: c.target,
          distanceKm: c.distanceKm,
          isChosen: c.target.id === best.target.id
        }))
      });

      totalDistanceKm = Number((totalDistanceKm + best.distanceKm).toFixed(2));
      segments.push({
        legIndex: stepNum,
        from: current,
        to: best.target,
        distanceKm: best.distanceKm,
        pathNodes: best.leg.pathNodes || [current.id, best.target.id],
        coordinates: best.leg.coordinates || [
          [current.lng, current.lat],
          [best.target.lng, best.target.lat]
        ],
        viaText: best.leg.viaText || `${current.name} → ${best.target.name}`,
        roadNames: best.leg.roadNames || []
      });

      order.push(best.target);
      unvisited.splice(best.indexInUnvisited, 1);
      current = best.target;
    }

    return {
      mode: 'greedy',
      modeLabel: 'Otomatis (Greedy Algorithm)',
      order,
      segments,
      totalDistanceKm,
      decisionSteps
    };
  }

  global.NavApp = global.NavApp || {};
  global.NavApp.Algorithms = {
    MinHeap,
    RoadGraph,
    haversineKm,
    dijkstra,
    solveSequential,
    solveGreedy
  };
})(window);
