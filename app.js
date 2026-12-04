/* ============================================================
   Brownsville Inequality Map — app.js
   Housing and capital in Cameron County, Texas, from public records.
   Every layer comes from a named public source; see About and METHOD.md.
   Shares the look and the indicator definitions of the Houston Inequality Map,
   so the two can be read side by side.
   ============================================================ */

(function () {
  'use strict';

  var ACS_LABEL = 'ACS 2020–24';
  var DEFAULT_LAYER = 'capital';

  var state = {
    activeLayers: new Set(),
    layerData: {},
    layerGroups: {},
    map: null,
    indicator: { owners: 'company_owned_pct', capital: 'value_change_10y', lending: 'investor_share' },
    politicalType: 'city',
  };

  var NO_DATA = '#3a3f47';
  var incomeScale = chroma.scale('viridis').domain([15000, 120000]);
  var hispanicScale = chroma.scale(['#f7fbff', '#6baed6', '#08306b']).domain([50, 75, 100]);
  var PURPLES = ['#f2f0f7', '#9e9ac8', '#3f007d'];
  var HEAT = ['#ffffcc', '#fd8d3c', '#800026'];
  var BLUES = ['#f7fbff', '#6baed6', '#08306b'];
  var DIVERGING = ['#2166ac', '#f7f7f7', '#b2182b'];

  // ── Helpers ────────────────────────────────────────────────
  function pct(v) { return v != null ? v.toFixed(1) + '%' : '—'; }
  function money(v) { return v != null ? '$' + Math.round(v).toLocaleString() : 'No data'; }
  function signed(v, unit) { return v == null ? 'No data' : (v > 0 ? '+' : '') + v.toFixed(1) + unit; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function link(url, text) {
    return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text || 'source') + '</a>';
  }
  function onClick(layer, fn) {
    layer.on('click', function (e) { L.DomEvent.stopPropagation(e); fn(e); });
  }
  function gradient(scale) {
    var dom = scale.domain(), stops = [];
    for (var i = 0; i <= 8; i++) stops.push(scale(dom[0] + (dom[dom.length - 1] - dom[0]) * i / 8).hex());
    return 'linear-gradient(to right, ' + stops.join(', ') + ')';
  }
  function monthName(d) {
    if (!d) return '';
    var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names[parseInt(d.slice(5, 7), 10) - 1] + ' ' + d.slice(0, 4);
  }

  // ── Indicators ─────────────────────────────────────────────
  // Scales for measures shared with the Houston map are the same as Houston's, so colors compare.
  var INDICATORS = {
    owners: {
      company_owned_pct: { label: 'Homes owned by companies', short: 'Company-owned',
        scale: chroma.scale(PURPLES).domain([0, 6, 12]), min: '0%', max: '12%+', fmt: pct,
        desc: 'Share of single-family homes whose owner is an LLC, corporation or partnership ({own}). Builders, banks, governments, housing authorities and family trusts are excluded, and so are company-held homes built in the last two years (mostly unsold new construction). Countywide: {county}.' },
      no_homestead_pct: { label: 'Homes not claimed as the owner’s home', short: 'No homestead exemption',
        scale: chroma.scale(HEAT).domain([20, 40, 60]), min: '20% or less', max: '60%+', fmt: pct,
        desc: 'Share of single-family homes without a homestead exemption, so not claimed as the owner’s primary residence: rentals, second homes, and some owners who never filed ({own}). Countywide: {county}.' },
      out_of_state_owner_pct: { label: 'Owners mailing from outside Texas', short: 'Out-of-state owners',
        scale: chroma.scale(PURPLES).domain([0, 3, 6]), min: '0%', max: '6%+', fmt: pct,
        desc: 'Share of single-family homes whose owner’s tax-bill address is outside Texas ({own}). Countywide: {county}.' },
      recent_company_pct: { label: 'Recent buyers that are companies', short: 'Recent buyers: companies',
        scale: chroma.scale(PURPLES).domain([0, 15, 30]), min: '0%', max: '30%+', fmt: pct,
        desc: 'Of existing single-family homes whose latest deed is dated {since} or later, the share now owned by a company. Countywide: {county}.' },
    },
    capital: {
      value_change_10y: { label: 'Home value change, 10 years', short: '10-yr value change',
        scale: chroma.scale(['#fff5eb', '#fd8d3c', '#7f2704']).domain([0, 50, 100]), min: '0% or less', max: '+100%',
        fmt: function (v) { return signed(v, '%'); },
        desc: 'Change in Zillow’s typical home value (ZHVI), {d10} to {latest}. Not adjusted for inflation. Same color scale as the Houston map.' },
      value_change_1y: { label: 'Home value change, 1 year', short: '1-yr value change',
        scale: chroma.scale(DIVERGING).domain([-10, 0, 10]), min: '−10%', max: '+10%',
        fmt: function (v) { return signed(v, '%'); },
        desc: 'Change in Zillow’s typical home value (ZHVI), {d1} to {latest}. Blue = falling, red = rising.' },
      home_value: { label: 'Typical home value', short: 'Home value',
        scale: chroma.scale('viridis').domain([150000, 450000]), min: '$150K', max: '$450K+', fmt: money,
        desc: 'Zillow Home Value Index (mid-tier homes), {latest}.' },
      rent_change_1y: { label: 'Rent change, 1 year', short: '1-yr rent change',
        scale: chroma.scale(DIVERGING).domain([-8, 0, 8]), min: '−8%', max: '+8%',
        fmt: function (v) { return signed(v, '%'); },
        desc: 'Change in Zillow’s observed asking rent (ZORI), {d1} to {latest}. Zillow publishes rents for only a few Cameron County ZIPs; in Brownsville its series begins in 2024.' },
      rent: { label: 'Typical asking rent', short: 'Asking rent',
        scale: chroma.scale('viridis').domain([900, 2500]), min: '$900', max: '$2,500+',
        fmt: function (v) { return v == null ? 'No data' : money(v) + '/mo'; },
        desc: 'Zillow Observed Rent Index, {latest}: typical asking rent on new leases, which runs above what existing tenants pay.' },
      price_to_income: { label: 'Home value to income', short: 'Value ÷ income',
        scale: chroma.scale(HEAT).domain([2, 5, 8]), min: '2×', max: '8×+',
        fmt: function (v) { return v == null ? 'No data' : v.toFixed(1) + '×'; },
        desc: 'Typical home value ({latest}) divided by median household income ({acs}). Higher = less affordable to local earners.' },
      rent_burdened_pct: { label: 'Rent-burdened renters', short: 'Rent-burdened',
        scale: chroma.scale(HEAT).domain([25, 50, 75]), min: '25%', max: '75%+', fmt: pct,
        desc: 'Share of renter households paying 30% or more of income on rent ({acs}).' },
      renter_pct: { label: 'Renter share', short: 'Renters',
        scale: chroma.scale(BLUES).domain([0, 50, 100]), min: '0%', max: '100%', fmt: pct,
        desc: 'Share of occupied homes that are rented ({acs}).' },
    },
    lending: {
      investor_share: { label: 'Mortgages for investment properties', short: 'Investor loans',
        scale: chroma.scale(PURPLES).domain([0, 15, 30]), min: '0%', max: '30%+', fmt: pct,
        desc: 'Share of home-purchase mortgages (1–4 unit homes) where the buyer said the home is an investment property. Undercounts investors, who often pay cash. HMDA {years}; countywide {county}.' },
      denial_rate: { label: 'Mortgage denial rate', short: 'Denial rate',
        scale: chroma.scale(HEAT).domain([5, 15, 30]), min: '5%', max: '30%+', fmt: pct,
        desc: 'Share of owner-occupant home-purchase applications that lenders denied. HMDA {years}; countywide {county}.' },
      hispanic_share: { label: 'Loans to Hispanic or Latino buyers', short: 'Hispanic buyers',
        scale: chroma.scale(BLUES).domain([0, 50, 100]), min: '0%', max: '100%', fmt: pct,
        desc: 'Share of owner-occupant home-purchase mortgages that went to Hispanic or Latino borrowers. HMDA {years}; countywide {county}.' },
    },
  };

  function meta(kind) {
    var cap = (state.layerData.capital || {}).metadata || {};
    var own = ((state.layerData.ownership || {}).metadata) || {};
    var lend = ((state.layerData.lending || {}).metadata) || {};
    var latest = cap.latest_month || '';
    function back(n) { return latest ? (parseInt(latest.slice(0, 4), 10) - n) + latest.slice(4) : ''; }
    var years = lend.years || [];
    return { latest: monthName(latest), d1: monthName(back(1)), d10: monthName(back(10)), acs: 'Census ' + ACS_LABEL,
      own: own.label || '', since: own.recent_since || '', seriesYears: cap.series_years || [],
      years: years.length ? years[0] + '–' + years[years.length - 1] : '',
      county: kind === 'owners' ? state.ownerCounty : kind === 'lending' ? (lend.county_benchmark || {}) : {} };
  }
  function fillDesc(kind, key) {
    var m = meta(kind), d = INDICATORS[kind][key];
    var c = m.county && m.county[key] != null ? pct(m.county[key]) : '—';
    return d.desc.replace('{own}', m.own).replace('{since}', m.since).replace('{latest}', m.latest)
      .replace('{d1}', m.d1).replace('{d10}', m.d10).replace(/\{acs\}/g, m.acs).replace('{years}', m.years).replace('{county}', c);
  }

  // ── Map and data ───────────────────────────────────────────
  function initMap() {
    state.map = L.map('map', { center: [25.93, -97.49], zoom: 12 });
    // Facility points get their own pane above all polygon layers, whatever order layers are switched on.
    state.map.createPane('points');
    state.map.getPane('points').style.zIndex = 450;
    // Basemap: OpenFreeMap's dark vector style (free, no API key). CARTO's raster tiles have
    // required a key since 2026-09-25. Falls back to OpenStreetMap raster tiles without WebGL.
    var BASEMAP_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    var glOK = false;
    try { glOK = !!(window.maplibregl && L.maplibreGL && (!maplibregl.supported || maplibregl.supported())); } catch (e) { glOK = false; }
    if (glOK) {
      L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/dark', attribution: BASEMAP_ATTR }).addTo(state.map);
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(state.map);
    }
    ['income', 'race', 'owners', 'capital', 'lending', 'floods', 'pollution', 'projects', 'colonias', 'political'].forEach(function (n) { state.layerGroups[n] = L.layerGroup(); });
  }

  function getJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.json();
    });
  }

  function loadAllData() {
    var files = {
      tracts: 'data/census/tracts.geojson',
      ownership: 'data/capital/ownership_tract.json',
      capital: 'data/capital/capital_flow.geojson',
      lending: 'data/capital/hmda_tracts.geojson',
      pollution: 'data/environment/tri_sites.geojson',
      floods: 'data/environment/flood_zones.geojson',
      projects: 'data/projects/major_projects.geojson',
      colonias: 'data/housing/colonias.geojson',
      political: 'data/political/districts.geojson',
    };
    return Promise.allSettled(Object.keys(files).map(function (k) {
      return getJSON(files[k]).then(function (d) { state.layerData[k] = d; });
    })).then(function (results) {
      results.forEach(function (r) { if (r.status === 'rejected') console.info('Layer not loaded:', r.reason.message); });
      // Join ownership measures onto the tract polygons, and compute county-wide shares (weighted by homes).
      var own = (state.layerData.ownership || {}).areas || {};
      var tracts = state.layerData.tracts;
      if (tracts) {
        state.layerData.owners = { type: 'FeatureCollection', features: tracts.features.map(function (f) {
          return { type: 'Feature', geometry: f.geometry, properties: Object.assign({ name: f.properties.name, tract_id: f.properties.tract_id }, own[f.properties.tract_id] || {}) };
        }) };
      }
      state.ownerCounty = {};
      Object.keys(INDICATORS.owners).forEach(function (k) {
        var num = 0, den = 0, base = k === 'recent_company_pct' ? 'recent_sales' : 'homes';
        Object.keys(own).forEach(function (t) {
          var a = own[t];
          if (a[k] != null && a[base]) { num += a[k] * a[base]; den += a[base]; }
        });
        state.ownerCounty[k] = den ? Math.round(10 * num / den) / 10 : null;
      });
      var have = { income: tracts, race: tracts, owners: state.layerData.owners, capital: state.layerData.capital, lending: state.layerData.lending, pollution: state.layerData.pollution, floods: state.layerData.floods,
        projects: state.layerData.projects, colonias: state.layerData.colonias, political: state.layerData.political };
      Object.keys(have).forEach(function (k) {
        var d = have[k];
        if (!(d && d.features && d.features.length)) document.getElementById('group-' + k).classList.add('hidden-layer-group');
      });
    });
  }

  // ── Layers ─────────────────────────────────────────────────
  function choropleth(groupName, data, colorOf, tooltip, infoType) {
    var group = state.layerGroups[groupName];
    group.clearLayers();
    if (!data) return;
    L.geoJSON(data, {
      style: function (f) {
        var c = colorOf(f.properties);
        return { fillColor: c || NO_DATA, fillOpacity: 0.65, color: 'rgba(255,255,255,0.18)', weight: 0.8 };
      },
      onEachFeature: function (f, layer) {
        onClick(layer, function () { showInfoPanel(f, infoType); });
        layer.bindTooltip(function () { return tooltip(f.properties); }, { sticky: true, className: 'dark-tooltip' });
        layer.on('mouseover', function () { layer.setStyle({ fillOpacity: 0.85, weight: 2, color: 'rgba(255,255,255,0.5)' }); });
        layer.on('mouseout', function () { layer.setStyle({ fillOpacity: 0.65, weight: 0.8, color: 'rgba(255,255,255,0.18)' }); });
      },
    }).addTo(group);
  }

  function buildIncome() {
    choropleth('income', state.layerData.tracts,
      function (p) { return p.income != null ? incomeScale(p.income).hex() : null; },
      function (p) { return '<strong>' + esc(p.name) + '</strong><br>Median income: ' + money(p.income); }, 'tract');
  }
  function buildRace() {
    choropleth('race', state.layerData.tracts,
      function (p) { return p.pct_hispanic != null ? hispanicScale(p.pct_hispanic).hex() : null; },
      function (p) { return '<strong>' + esc(p.name) + '</strong><br>Hispanic or Latino: ' + pct(p.pct_hispanic); }, 'tract');
  }
  function buildIndicatorLayer(kind, data, title, infoType) {
    var key = state.indicator[kind], def = INDICATORS[kind][key];
    updateLegend(kind);
    choropleth(kind, data,
      function (p) { return p[key] != null ? def.scale(p[key]).hex() : null; },
      function (p) { return '<strong>' + esc(title(p)) + '</strong><br>' + def.short + ': ' + def.fmt(p[key]); }, infoType);
  }
  // Toxic releases (EPA TRI). Circle area is proportional to on-site air releases, on the same
  // scale as the Houston map, so the two can be compared directly.
  function triRadius(lb) { return lb > 0 ? Math.max(3, Math.min(30, 3 + 27 * Math.sqrt(lb / 1700000))) : 3; }
  function lbs(v) { return v == null ? '—' : Math.round(v).toLocaleString() + ' lb'; }
  function buildPollution() {
    var group = state.layerGroups.pollution;
    group.clearLayers();
    var data = state.layerData.pollution;
    if (!data) return;
    data.features.forEach(function (f) {       // largest first, so small circles stay on top
      var c = f.geometry.coordinates, p = f.properties, air = p.air_lb || 0;
      var m = L.circleMarker([c[1], c[0]], {
        pane: 'points',
        radius: triRadius(air),
        fillColor: air > 0 ? '#ff8c00' : '#9ca3af', fillOpacity: air > 0 ? 0.7 : 0.6,
        color: air > 0 ? '#ffb366' : '#d1d5db', weight: 1,
      });
      onClick(m, function () { showInfoPanel(f, 'tri'); });
      m.bindTooltip('<strong>' + esc(p.facility_name) + '</strong><br>Air releases: ' + lbs(air), { sticky: false, className: 'dark-tooltip' });
      m.addTo(group);
    });
  }

  // FEMA flood zones: 1% annual-chance zones solid, 0.2% zone faint.
  function floodStyle(p) {
    var moderate = p.flood_risk === 'moderate';
    return { fillColor: p.flood_risk === 'coastal' ? '#0066cc' : '#0064ff', fillOpacity: moderate ? 0.12 : 0.35,
      color: '#0088ff', weight: moderate ? 0.5 : 1, opacity: 0.5 };
  }
  function buildFloods() {
    var group = state.layerGroups.floods;
    group.clearLayers();
    var data = state.layerData.floods;
    if (!data) return;
    L.geoJSON(data, {
      style: function (f) { return floodStyle(f.properties); },
      onEachFeature: function (f, layer) {
        onClick(layer, function () { showInfoPanel(f, 'flood'); });
        layer.on('mouseover', function () { layer.setStyle({ fillOpacity: 0.55, weight: 2 }); });
        layer.on('mouseout', function () { layer.setStyle(floodStyle(f.properties)); });
      },
    }).addTo(group);
  }

  // Land held for the big industrial projects (appraisal-district records).
  var PROJECT_COLORS = { rio_grande_lng: '#f59e0b', spacex: '#e5e7eb' };
  function buildProjects() {
    var group = state.layerGroups.projects;
    group.clearLayers();
    var data = state.layerData.projects;
    if (!data) return;
    L.geoJSON(data, {
      style: function (f) {
        var c = PROJECT_COLORS[f.properties.id] || '#f59e0b';
        return { fillColor: c, fillOpacity: 0.35, color: c, weight: 2, opacity: 0.95 };
      },
      onEachFeature: function (f, layer) {
        onClick(layer, function () { showInfoPanel(f, 'project'); });
        layer.bindTooltip('<strong>' + esc(f.properties.name) + '</strong><br>' + esc(f.properties.kind), { sticky: true, className: 'dark-tooltip' });
        layer.on('mouseover', function () { layer.setStyle({ fillOpacity: 0.55 }); });
        layer.on('mouseout', function () { layer.setStyle({ fillOpacity: 0.35 }); });
      },
    }).addTo(group);
  }

  // Colonias (HUD Section 916 points).
  function buildColonias() {
    var group = state.layerGroups.colonias;
    group.clearLayers();
    var data = state.layerData.colonias;
    if (!data) return;
    data.features.forEach(function (f) {
      var c = f.geometry.coordinates;
      var m = L.circleMarker([c[1], c[0]], { pane: 'points', radius: 4.5, fillColor: '#2dd4bf', fillOpacity: 0.85, color: '#0f766e', weight: 1 });
      onClick(m, function () { showInfoPanel(f, 'colonia'); });
      m.bindTooltip(esc(f.properties.name) + (f.properties.name_truncated ? '…' : ''), { className: 'dark-tooltip' });
      m.addTo(group);
    });
  }

  // Political districts, one level at a time.
  var partyColors = { D: '#3b82f6', R: '#ef4444', NP: '#a78bfa', Unknown: '#6b7280' };
  var partyNames = { D: 'Democrat', R: 'Republican', NP: 'Nonpartisan office' };
  function interiorPoint(layer) {
    var b = layer.getBounds(), c = b.getCenter(), rings = [];
    (function collect(ll) {
      if (!ll.length) return;
      if (ll[0] instanceof L.LatLng) { rings.push(ll); return; }
      ll.forEach(collect);
    })(layer.getLatLngs());
    var y = c.lat, xs = [];
    rings.forEach(function (ring) {
      for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        var a = ring[i], p = ring[j];
        if ((a.lat > y) !== (p.lat > y)) xs.push(a.lng + (y - a.lat) * (p.lng - a.lng) / (p.lat - a.lat));
      }
    });
    xs.sort(function (m, n) { return m - n; });
    var best = null, w = -1;
    for (var k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > w) { w = xs[k + 1] - xs[k]; best = (xs[k] + xs[k + 1]) / 2; }
    return best == null ? c : L.latLng(y, best);
  }
  function buildPolitical() {
    var group = state.layerGroups.political;
    group.clearLayers();
    var data = state.layerData.political;
    if (!data) return;
    var filtered = { type: 'FeatureCollection', features: data.features.filter(function (f) { return f.properties.district_type === state.politicalType; }) };
    L.geoJSON(filtered, {
      style: function (f) {
        var c = partyColors[f.properties.party] || partyColors.Unknown;
        return { fillColor: c, fillOpacity: 0.08, color: c, weight: 3, opacity: 0.9, dashArray: '6 4' };
      },
      onEachFeature: function (f, layer) {
        var p = f.properties, c = partyColors[p.party] || partyColors.Unknown;
        L.marker(interiorPoint(layer), {
          icon: L.divIcon({ className: 'political-label', html: '<span style="color:' + c + ';border-color:' + c + '">' + esc(p.district_number) + '</span>', iconSize: null }),
          interactive: false,
        }).addTo(group);
        onClick(layer, function () { showInfoPanel(f, 'political'); });
        layer.bindTooltip('<strong>' + esc(p.name) + '</strong><br><span style="color:' + c + '">' + esc(p.representative) +
          (p.party === 'D' || p.party === 'R' ? ' (' + p.party + ')' : '') + '</span>', { sticky: true, className: 'dark-tooltip' });
        layer.on('mouseover', function () { layer.setStyle({ fillOpacity: 0.25, weight: 4, dashArray: null }); });
        layer.on('mouseout', function () { layer.setStyle({ fillOpacity: 0.08, weight: 3, dashArray: '6 4' }); });
      },
    }).addTo(group);
  }
  function initPoliticalSelector() {
    var select = document.getElementById('political-type-select');
    select.value = state.politicalType;
    select.addEventListener('change', function () {
      state.politicalType = select.value;
      if (state.activeLayers.has('political')) buildPolitical();
    });
    var m = (state.layerData.political || {}).metadata || {}, cw = m.countywide || {};
    var el = document.getElementById('political-countywide');
    if (el && cw.county_judge) el.textContent = 'Countywide and at-large: County Judge ' + cw.county_judge + '. Brownsville Mayor ' + cw.mayor + '; ' + cw.at_large + '. ' + (m.not_shown || '');
  }

  var builders = {
    income: buildIncome,
    race: buildRace,
    owners: function () { buildIndicatorLayer('owners', state.layerData.owners, function (p) { return p.name; }, 'tract'); },
    capital: function () { buildIndicatorLayer('capital', state.layerData.capital, function (p) { return 'ZIP ' + p.zip; }, 'zip'); },
    lending: function () { buildIndicatorLayer('lending', state.layerData.lending, function (p) { return p.name; }, 'tract'); },
    pollution: buildPollution,
    floods: buildFloods,
    projects: buildProjects,
    colonias: buildColonias,
    political: buildPolitical,
  };

  function updateLegend(kind) {
    var def = INDICATORS[kind][state.indicator[kind]];
    document.getElementById(kind + '-gradient').style.background = gradient(def.scale);
    document.getElementById(kind + '-range-min').textContent = def.min;
    document.getElementById(kind + '-range-max').textContent = def.max;
    document.getElementById(kind + '-indicator-desc').textContent = fillDesc(kind, state.indicator[kind]);
  }

  function initSelector(kind, data) {
    var select = document.getElementById(kind + '-indicator-select');
    var feats = (data && data.features) || [];
    Object.keys(INDICATORS[kind]).forEach(function (k) {
      if (!feats.some(function (f) { return f.properties[k] != null; })) return;   // no data for this measure
      var o = document.createElement('option');
      o.value = k; o.textContent = INDICATORS[kind][k].label;
      select.appendChild(o);
    });
    if (!select.querySelector('option[value="' + state.indicator[kind] + '"]') && select.options.length) state.indicator[kind] = select.options[0].value;
    select.value = state.indicator[kind];
    select.addEventListener('change', function () {
      state.indicator[kind] = select.value;
      if (state.activeLayers.has(kind)) builders[kind](); else updateLegend(kind);
    });
    if (data) updateLegend(kind);
  }

  // ── Info panel ─────────────────────────────────────────────
  function section(title, body) {
    return '<div class="info-section">' + (title ? '<h4>' + title + '</h4>' : '') + body + '</div>';
  }
  function row(label, value, style) {
    return '<div class="info-row"><span class="label">' + label + '</span><span class="value"' +
      (style ? ' style="' + style + '"' : '') + '>' + value + '</span></div>';
  }
  function note(text) { return '<p class="info-note">' + text + '</p>'; }
  function hi(kind, k) { return state.activeLayers.has(kind) && state.indicator[kind] === k ? 'color:var(--accent);font-weight:600;' : ''; }

  function sparkline(values, years, color, fmt) {
    var pts = values.map(function (v, i) { return v == null ? null : [i, v]; }).filter(Boolean);
    if (pts.length < 2) return '<p class="info-note">Not enough Zillow data for a trend.</p>';
    var W = 260, H = 56, pad = 4;
    var lo = Math.min.apply(null, pts.map(function (p) { return p[1]; }));
    var hiV = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
    var sx = function (i) { return pad + (W - 2 * pad) * i / (values.length - 1); };
    var sy = function (v) { return hiV === lo ? H / 2 : H - pad - (H - 2 * pad) * (v - lo) / (hiV - lo); };
    var d = pts.map(function (p, k) { return (k ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1); }).join(' ');
    var first = pts[0], last = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img">' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2"/>' +
      '<circle cx="' + sx(last[0]) + '" cy="' + sy(last[1]) + '" r="3" fill="' + color + '"/></svg>' +
      '<div class="spark-axis"><span>' + years[first[0]] + ': ' + fmt(first[1]) + '</span><span>' + years[last[0]] + ': ' + fmt(last[1]) + '</span></div>';
  }

  var infoBuilders = {
    tract: function (p) {
      var t = null, o = null, l = null;
      ((state.layerData.tracts || {}).features || []).forEach(function (f) { if (f.properties.tract_id === p.tract_id) t = f.properties; });
      o = ((state.layerData.ownership || {}).areas || {})[p.tract_id] || null;
      ((state.layerData.lending || {}).features || []).forEach(function (f) { if (f.properties.tract_id === p.tract_id) l = f.properties; });
      var m = meta('owners'), lm = meta('lending');
      var O = INDICATORS.owners, LI = INDICATORS.lending;
      var html = '<h3>' + esc(p.name) + '</h3>';
      if (t) {
        html += section('Residents (' + ACS_LABEL + ')',
          row('Population', t.population != null ? t.population.toLocaleString() : '—') +
          row('Median household income', money(t.income) + (t.income_moe != null ? ' <span class="moe">± ' + money(t.income_moe) + '</span>' : '')) +
          row('Poverty rate', pct(t.poverty_rate)) + row('Renters', pct(t.renter_pct)) + row('Rent-burdened renters', pct(t.rent_burdened_pct)) +
          row('Hispanic or Latino', pct(t.pct_hispanic)) + row('White (non-Hispanic)', pct(t.pct_white)) +
          row('Black (non-Hispanic)', pct(t.pct_black)) + row('Asian (non-Hispanic)', pct(t.pct_asian)));
      }
      if (o) {
        html += section('Single-family homes (' + esc(m.own) + ')',
          row('Homes', o.homes.toLocaleString()) +
          Object.keys(O).map(function (k) {
            return k === 'recent_company_pct'
              ? (o.recent_sales != null ? row('Deeds since ' + esc(m.since), o.recent_sales.toLocaleString()) : '') + row(O[k].short, pct(o[k]), hi('owners', k))
              : row(O[k].short, pct(o[k]), hi('owners', k));
          }).join('') +
          (o.new_build_company ? row('New homes held by companies (excluded)', o.new_build_company.toLocaleString()) : ''));
      }
      if (l) {
        var bench = lm.county || {};
        html += section('Home-purchase mortgages (HMDA ' + lm.years + ')',
          row('Loans originated', (l.purchase_loans || 0).toLocaleString()) +
          Object.keys(LI).map(function (k) {
            return row(LI[k].short, pct(l[k]) + (bench[k] != null ? ' <span class="moe">county ' + pct(bench[k]) + '</span>' : ''), hi('lending', k));
          }).join(''));
      }
      return html + section('', note('Census ACS 5-year estimates; Cameron Appraisal District parcel records; HMDA loan records. ' +
        'Shares are withheld where there are fewer than 50 homes or 20 loans. Cash purchases are not in HMDA, so investor buying is undercounted.'));
    },
    flood: function (p) {
      return '<h3>FEMA flood zone ' + esc(p.zone || '') + '</h3>' +
        section('Classification', row('Zone', esc(p.zone || '')) +
          row('Risk', esc(p.flood_risk === 'moderate' ? '0.2% annual chance' : p.flood_risk === 'coastal' ? '1% annual chance, coastal' : '1% annual chance'),
            'color:' + (p.flood_risk === 'moderate' ? 'var(--warning)' : 'var(--danger)'))) +
        section('', '<p class="info-text">' + esc(p.zone_description || '') + '</p>' +
          note('FEMA National Flood Hazard Layer, simplified for the web. For an official determination use the ' +
            link('https://msc.fema.gov/portal/home', 'FEMA Flood Map Service Center') + '.'));
    },
    tri: function (p) {
      var m = (state.layerData.pollution || {}).metadata || {};
      var chems = (p.top_chemicals || []).map(function (c) { return row(esc(c[0]), lbs(c[1])); }).join('');
      return '<h3>' + esc(p.facility_name) + '</h3>' +
        section('Facility', (p.parent ? row('Parent company', esc(p.parent)) : '') + row('Industry', esc(p.industry || '—')) +
          row('Address', esc(p.address || '—'))) +
        section('Reported releases (EPA TRI, ' + esc(m.year || '') + ')',
          row('Released into the air on site', lbs(p.air_lb), 'color:var(--accent);font-weight:600;') +
          row('…of which carcinogens', lbs(p.carcinogen_air_lb)) +
          row('Total releases, incl. off-site disposal', lbs(p.total_lb)) +
          row('Chemicals reported', p.n_chemicals != null ? p.n_chemicals : '—') +
          (p.dioxin_g ? row('Dioxins (reported in grams)', p.dioxin_g + ' g') : '')) +
        (chems ? section('Largest air releases', chems) : '') +
        section('', note('Self-reported to the U.S. EPA Toxics Release Inventory by facilities above reporting thresholds. ' +
          'Releases are not the same as exposure or health risk. TRI ID ' + esc(p.tri_facility_id) + '. Source: ' +
          link(m.source_url || 'https://www.epa.gov/toxics-release-inventory-tri-program', 'EPA TRI') + '.'));
    },
    project: function (p) {
      var links = (p.links || []).map(function (l) { return link(l[1], esc(l[0])); }).join('<br>');
      return '<h3>' + esc(p.name) + '</h3>' +
        section(esc(p.kind), row('Developer', esc(p.developer)) +
          row('Land in appraisal records', p.acres.toLocaleString() + ' acres') +
          row('Accounts', p.accounts.toLocaleString()) + row('Appraised market value', money(p.market_value))) +
        (p.flood_1pct_share != null ? section('Flood exposure (FEMA)',
          row('In the 1% (\u201c100-year\u201d) flood zone', p.flood_1pct_share + '% of the land', 'color:var(--accent);font-weight:600;') +
          row('In the 1% or 0.2% zones', p.flood_any_share + '%') +
          note('Share of the parcel area shown, against FEMA\u2019s effective flood maps. Not an official determination for any structure.')) : '') +
        section('Status (as of ' + esc(p.as_of) + ')', '<p class="info-text">' + esc(p.status) + '</p>') +
        section('', note(esc(p.land) + ' Appraised values are for property tax and can be far below construction cost.') + note(links));
    },
    colonia: function (p) {
      var m = (state.layerData.colonias || {}).metadata || {};
      return '<h3>' + esc(p.name) + (p.name_truncated ? '…' : '') + '</h3>' +
        section('Colonia', row('HUD ID', esc(p.hud_id || '—'))) +
        section('', note('A colonia is a community near the border that a state has designated as lacking adequate water, sewer or housing (Section 916, Cranston-Gonzalez National Affordable Housing Act). ' +
          'HUD shows each as a point with a name cut off at 25 characters. The Texas Attorney General’s colonia boundaries and infrastructure ratings are not public downloads. Source: ' +
          link(m.source_url || '#', 'HUD Colonias Communities') + ' (layer last edited ' + esc(m.layer_last_edited || '—') + ').'));
    },
    political: function (p) {
      var c = partyColors[p.party] || partyColors.Unknown;
      var nxt = p.next_representative ? row('Takes office Jan 2027', esc(p.next_representative) + ' (' + esc(p.next_party) + ')', 'color:' + (partyColors[p.next_party] || '#fff') + ';font-weight:600;') : '';
      return '<h3>' + esc(p.name) + '</h3>' +
        section('Officeholder', row('Name', esc(p.representative)) + row('Party', partyNames[p.party] || 'Unknown', 'color:' + c + ';font-weight:600;') + nxt) +
        section('', note((p.party === 'NP' ? 'Brownsville city elections are nonpartisan. ' : '') + 'Officeholders as of ' + esc(p.as_of) + '. Source: ' +
          link(p.source, 'officeholder') + '. District lines are clipped to Cameron County.'));
    },
    zip: function (p) {
      var m = meta('capital'), I = INDICATORS.capital;
      function r(k) { return row(I[k].short, I[k].fmt(p[k]), hi('capital', k)); }
      return '<h3>ZIP ' + esc(p.zip) + '</h3>' +
        section('Home values (Zillow, ' + m.latest + ')', r('home_value') + r('value_change_1y') + r('value_change_10y') +
          sparkline(p.value_series || [], m.seriesYears, '#fd8d3c', function (v) { return '$' + Math.round(v / 1000) + 'K'; })) +
        section('Asking rents (Zillow, ' + m.latest + ')', r('rent') + r('rent_change_1y')) +
        section('Residents (' + m.acs + ', whole ZIP area)',
          row('Median household income', p.median_income != null ? money(p.median_income) + (p.median_income_moe != null ? ' <span class="moe">± ' + money(p.median_income_moe) + '</span>' : '') : 'No data') +
          r('price_to_income') + r('rent_burdened_pct') + r('renter_pct') +
          row('Population', p.population != null ? p.population.toLocaleString() : '—')) +
        (p.homes != null ? section('Single-family homes in Cameron County (' + esc(meta('owners').own) + ')',
          row('Homes', p.homes.toLocaleString()) + row('Company-owned', pct(p.company_owned_pct)) +
          row('No homestead exemption', pct(p.no_homestead_pct)) + row('Out-of-state owners', pct(p.out_of_state_owner_pct))) : '') +
        section('', note((p.acs_note ? esc(p.acs_note) + '. ' : '') +
          'Zillow figures are typical values in nominal dollars; asking rents reflect new leases. Sources: ' +
          link('https://www.zillow.com/research/data/', 'Zillow Research') + ', ' + link('https://censusreporter.org', 'Census ACS via Census Reporter') + '.'));
    },
  };

  function showInfoPanel(feature, type) {
    document.getElementById('info-content').innerHTML = infoBuilders[type](feature.properties);
    document.getElementById('info-panel').classList.remove('hidden');
  }

  // ── Controls ───────────────────────────────────────────────
  function initLayerToggles() {
    document.querySelectorAll('.layer-toggle input').forEach(function (input) {
      input.addEventListener('change', function () {
        var name = input.getAttribute('data-layer');
        var group = input.closest('.layer-group');
        if (input.checked) {
          state.activeLayers.add(name);
          group.classList.add('active');
          builders[name]();
          state.layerGroups[name].addTo(state.map);
        } else {
          state.activeLayers.delete(name);
          group.classList.remove('active');
          document.getElementById('info-panel').classList.add('hidden');
          state.map.removeLayer(state.layerGroups[name]);
        }
      });
    });
  }

  function initUI() {
    document.getElementById('sidebar-toggle').addEventListener('click', function () {
      document.getElementById('sidebar').classList.toggle('open');
    });
    document.getElementById('info-close').addEventListener('click', function () {
      document.getElementById('info-panel').classList.add('hidden');
    });
    document.getElementById('about-link').addEventListener('click', function (e) {
      e.preventDefault();
      document.getElementById('about-modal').classList.remove('hidden');
    });
    document.getElementById('modal-close').addEventListener('click', function () {
      document.getElementById('about-modal').classList.add('hidden');
    });
    document.getElementById('about-modal').addEventListener('click', function (e) {
      if (e.target === this) this.classList.add('hidden');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        document.getElementById('about-modal').classList.add('hidden');
        document.getElementById('info-panel').classList.add('hidden');
      }
    });
    state.map.on('click', function () {
      document.getElementById('info-panel').classList.add('hidden');
      if (window.innerWidth <= 768) document.getElementById('sidebar').classList.remove('open');
    });
  }

  function showLoading() {
    var o = document.createElement('div');
    o.className = 'loading-overlay';
    o.id = 'loading';
    o.innerHTML = '<div class="loading-spinner"></div><div class="loading-text">Loading map data…</div>';
    document.body.appendChild(o);
  }
  function hideLoading() {
    var o = document.getElementById('loading');
    if (o) { o.classList.add('fade-out'); setTimeout(function () { o.remove(); }, 600); }
  }

  function boot() {
    if (location.protocol === 'file:') {
      document.body.insertAdjacentHTML('beforeend',
        '<div class="file-warning">This map loads its data with fetch(), which browsers block for files opened directly. ' +
        'Run <code>python -m http.server 8000</code> in this folder and open <code>http://localhost:8000</code>.</div>');
    }
    showLoading();
    initMap();
    document.getElementById('income-gradient').style.background = gradient(incomeScale);
    document.getElementById('race-gradient').style.background = gradient(hispanicScale);
    loadAllData().then(function () {
      initLayerToggles();
      initSelector('owners', state.layerData.owners);
      initSelector('capital', state.layerData.capital);
      initSelector('lending', state.layerData.lending);
      initPoliticalSelector();
      initUI();
      // Open on the populated part of the county (water-only tracts excluded), so Brownsville reads in context.
      var t = state.layerData.tracts;
      if (t) {
        var b = L.geoJSON({ type: 'FeatureCollection', features: t.features.filter(function (f) { return f.properties.population > 0; }) }).getBounds();
        state.map.fitBounds(b, { padding: [12, 12] });
      }
      var first = document.getElementById('layer-' + DEFAULT_LAYER);
      if (first) { first.checked = true; first.dispatchEvent(new Event('change')); }
      hideLoading();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
