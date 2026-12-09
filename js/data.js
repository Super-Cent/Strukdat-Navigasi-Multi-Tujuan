/**
 * data.js
 * Dataset jaringan jalan (Weighted Graph) untuk area Surabaya Timur (sekitar ITS & Unair)
 * dengan koordinat GPS nyata agar sinkron dengan peta OpenStreetMap / OpenFreeMap 3D.
 */
(function (global) {
  'use strict';

  const NODES = [
    { id: 'unair_c', name: 'Kampus C Unair', short: 'Unair C', lat: -7.2666, lng: 112.7848, category: 'Kampus' },
    { id: 'rs_unair', name: 'RS Unair', short: 'RS Unair', lat: -7.2698, lng: 112.7835, category: 'Kesehatan' },
    { id: 'galaxy_mall', name: 'Galaxy Mall', short: 'Galaxy Mall', lat: -7.2756, lng: 112.7808, category: 'Komersial' },
    { id: 'asrama_haji', name: 'Asrama Haji', short: 'Asrama Haji', lat: -7.2846, lng: 112.7782, category: 'Publik' },
    { id: 'bundaran_its', name: 'Bundaran ITS', short: 'Bundaran ITS', lat: -7.2797, lng: 112.7905, category: 'Simpul' },
    { id: 'pens', name: 'PENS', short: 'PENS', lat: -7.2758, lng: 112.7937, category: 'Kampus' },
    { id: 'masjid_manarul', name: 'Masjid Manarul', short: 'Manarul', lat: -7.2820, lng: 112.7936, category: 'Ibadah' },
    { id: 'perpustakaan', name: 'Perpustakaan ITS', short: 'Perpus ITS', lat: -7.2814, lng: 112.7966, category: 'Kampus' },
    { id: 'tower2_its', name: 'Tower 2 ITS', short: 'Tower 2', lat: -7.2844, lng: 112.7953, category: 'Kampus' },
    { id: 'asrama_its', name: 'Asrama ITS', short: 'Asrama ITS', lat: -7.2876, lng: 112.7902, category: 'Hunian' },
    { id: 'hang_tuah', name: 'Univ. Hang Tuah', short: 'Hang Tuah', lat: -7.2916, lng: 112.7941, category: 'Kampus' },
    { id: 'pasar_keputih', name: 'Pasar Keputih', short: 'Ps. Keputih', lat: -7.2896, lng: 112.7995, category: 'Pasar' },
    { id: 'term_keputih', name: 'Terminal Keputih', short: 'Term. Keputih', lat: -7.2943, lng: 112.8022, category: 'Transport' },
    { id: 'pakuwon_city', name: 'Pakuwon City', short: 'Pakuwon City', lat: -7.2747, lng: 112.8065, category: 'Komersial' }
  ];

  // Edge tak berarah (undirected weighted road graph) beserta nama jalan untuk penjelasan rute
  const EDGES = [
    { from: 'unair_c', to: 'rs_unair', weight: 0.6, road: 'Jl. Mulyorejo' },
    { from: 'rs_unair', to: 'galaxy_mall', weight: 1.1, road: 'Jl. Dharmahusada Indah Timur' },
    { from: 'galaxy_mall', to: 'asrama_haji', weight: 1.4, road: 'Jl. Dr. Ir. H. Soekarno (MERR)' },
    { from: 'galaxy_mall', to: 'bundaran_its', weight: 1.5, road: 'Jl. Kertajaya Indah Timur' },
    { from: 'asrama_haji', to: 'bundaran_its', weight: 1.8, road: 'Jl. Arif Rahman Hakim' },
    { from: 'bundaran_its', to: 'pens', weight: 0.8, road: 'Jl. Raya ITS Utara' },
    { from: 'bundaran_its', to: 'masjid_manarul', weight: 0.6, road: 'Jl. Raya ITS' },
    { from: 'pens', to: 'perpustakaan', weight: 0.9, road: 'Jl. Teknik Kimia' },
    { from: 'pens', to: 'pakuwon_city', weight: 1.6, road: 'Jl. Kejawan Putih Tambak' },
    { from: 'masjid_manarul', to: 'perpustakaan', weight: 0.5, road: 'Jl. Teknik Mesin' },
    { from: 'masjid_manarul', to: 'tower2_its', weight: 0.5, road: 'Jl. Teknik Sipil' },
    { from: 'masjid_manarul', to: 'asrama_its', weight: 1.0, road: 'Jl. Teknik Lingkungan' },
    { from: 'perpustakaan', to: 'tower2_its', weight: 0.5, road: 'Jl. Teknik Elektro' },
    { from: 'tower2_its', to: 'asrama_its', weight: 0.9, road: 'Jl. Keputih Perintis' },
    { from: 'tower2_its', to: 'pasar_keputih', weight: 0.9, road: 'Jl. Keputih Tegal' },
    { from: 'tower2_its', to: 'hang_tuah', weight: 1.0, road: 'Jl. Arif Rahman Hakim Selatan' },
    { from: 'asrama_its', to: 'hang_tuah', weight: 0.8, road: 'Jl. Keputih Timur' },
    { from: 'hang_tuah', to: 'pasar_keputih', weight: 0.9, road: 'Jl. Keputih Tegal Timur' },
    { from: 'pasar_keputih', to: 'term_keputih', weight: 0.8, road: 'Jl. Raya Keputih' },
    { from: 'pasar_keputih', to: 'pakuwon_city', weight: 2.2, road: 'Jl. Kejawan Putih Mutiara' }
  ];

  // Skenario cepat agar pengguna/penguji bisa langsung melihat perbedaan Sesuai Urutan vs Greedy
  const PRESETS = [
    {
      id: 'preset_unair_loop',
      label: 'Skenario 1: Unair C → Asrama Haji → Hang Tuah → Perpus → PENS',
      description: 'Menunjukkan bagaimana rute zig-zag dari pengguna dirapikan oleh Greedy Algorithm.',
      startId: 'unair_c',
      destinationIds: ['asrama_haji', 'hang_tuah', 'perpustakaan', 'pens']
    },
    {
      id: 'preset_its_courier',
      label: 'Skenario 2: Bundaran ITS → Pakuwon → Galaxy Mall → Term. Keputih',
      description: 'Simulasi kurir antar paket ke empat penjuru area ITS & Keputih.',
      startId: 'bundaran_its',
      destinationIds: ['pakuwon_city', 'galaxy_mall', 'term_keputih']
    },
    {
      id: 'preset_keputih_delivery',
      label: 'Skenario 3: Asrama Haji → PENS → Asrama ITS → RS Unair → Ps. Keputih',
      description: 'Rute multi-tujuan 5 titik dengan perbedaan jarak yang kontras.',
      startId: 'asrama_haji',
      destinationIds: ['pens', 'asrama_its', 'rs_unair', 'pasar_keputih']
    }
  ];

  // Palet warna ruas rute (distinct, high-contrast colors per leg)
  const SEGMENT_COLORS = [
    '#2563EB', // Biru
    '#E11D48', // Merah Muda / Crimson
    '#059669', // Hijau Grab/Gojek
    '#D97706', // Oranye Amber
    '#7C3AED', // Ungu
    '#0891B2', // Cyan
    '#DB2777', // Magenta
    '#4F46E5'  // Indigo
  ];

  global.NavApp = global.NavApp || {};
  global.NavApp.Data = {
    NODES,
    EDGES,
    PRESETS,
    SEGMENT_COLORS
  };
})(window);
