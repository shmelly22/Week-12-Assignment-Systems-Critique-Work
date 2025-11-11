// Get references to key DOM elements
var q         = document.getElementById('q');
var go        = document.getElementById('go');
var geo       = document.getElementById('geo');
var cards     = document.getElementById('cards');
var statusBox = document.getElementById('status');
var errorBox  = document.getElementById('error');
var placeEl   = document.getElementById('place'); 
var coordsEl  = document.getElementById('coords');

// Show or hide status messages
function showStatus(msg){
  // If a message is provided, show it else hide the status UI completely
  if (msg) {
    statusBox.textContent = msg;
    statusBox.style.display = 'block';
  } else {
    statusBox.style.display = 'none';
  }
}

function showError(msg){
  // If a message is provided, show it else hide the error UI completely
  if (msg) {
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
  } else {
    errorBox.style.display = 'none';
  }
}

// Geocode a text place to lat/lon using Nominatim (OpenStreetMap)
function geocode(text){
  var url = 'https://nominatim.openstreetmap.org/search'
          + '?format=json&limit=1&countrycodes=us&q='
          + encodeURIComponent(text);

  return fetch(url, { headers: { 'Accept': 'application/json' } })
    .then(function(r){
      if (!r.ok) throw new Error('Geocoding failed');
      return r.json();
    })
    .then(function(data){
      // If nothing returns tell the user to try something else
      if (!data || !data.length) {
        throw new Error('No location found. Try a different place.');
      }
      return {
        lat: parseFloat(data[0].lat),
        lon: parseFloat(data[0].lon),
        label: data[0].display_name
      };
    });
}

// Get the forecast URL from lat/lon using NWS points API
function getForecastUrl(lat, lon){
  var purl = 'https://api.weather.gov/points/' + lat.toFixed(4) + ',' + lon.toFixed(4);

  return fetch(purl, {
    headers: { 'Accept':'application/geo+json' }
  })
  .then(function(r){
    if (!r.ok) throw new Error('Could not get forecast office.');
    return r.json();
  })
  .then(function(data){
    if (!data.properties || !data.properties.forecast) {
      throw new Error('No forecast here (try somewhere nearby).');
    }
    return data.properties.forecast;
  });
}

// Fetch forecast periods from the forecast URL
function fetchForecast(forecastUrl){
  return fetch(forecastUrl, { headers: { 'Accept':'application/geo+json' } })
    .then(function(r){
      if (!r.ok) throw new Error('Forecast failed');
      return r.json();
    })
    .then(function(data){
      return (data.properties && data.properties.periods) ? data.properties.periods : [];
    });
}

// Choose 7 daytime periods, one per day
function pickWeek(periods){
  var days = [];
  // Only take one period per calendar day
  var seenByDate = {};

  for (var i = 0; i < periods.length; i++){
    var p = periods[i];
    var d = new Date(p.startTime);
    // YYYY-MM-DD
    var key = d.toISOString().slice(0,10);
    var isNight = /night/i.test(p.name || '');

    if (!seenByDate[key] && !isNight){
      days.push(p);
      seenByDate[key] = true;
    }
    if (days.length >= 7) break;
  }

  // If nothing matched grab first 7 items as a fallback
  if (!days.length){
    return periods.slice(0,7);
  }
  return days;
}

// Derive a plain-text weather label if nothing matches, returns the raw shortForecast
function labelFromForecast(p){
  var t = (p.shortForecast || '').toLowerCase();

  if (t.indexOf('snow') > -1)       return 'Snow';
  if (t.indexOf('rain') > -1)       return 'Rain';
  if (t.indexOf('shower') > -1)     return 'Rain Showers';
  if (t.indexOf('thunder') > -1)    return 'Thunderstorms';
  if (t.indexOf('cloud') > -1)      return 'Cloudy';
  if (t.indexOf('wind') > -1)       return 'Windy';
  if (t.indexOf('clear') > -1)      return 'Clear';
  if (t.indexOf('sunny') > -1)      return 'Sunny';
  if (t.indexOf('partly') > -1)     return 'Partly Cloudy';
  if (t.indexOf('mostly') > -1)     return 'Mostly Cloudy';

  // Fallback to the raw shortForecast or a generic label
  return p.shortForecast || 'Forecast';
}

// Build a single DOM card for a forecast period shows the period name, a compact label, temperature, short forecast, wind, and detailed forecast text
function makeCard(p){
  var div = document.createElement('div');
  div.className = 'card';

  var when = document.createElement('div');
  when.className = 'when';

  when.textContent = (p.name || 'Forecast') + ' — ' + labelFromForecast(p);

  var temp = document.createElement('div');
  temp.className = 'temp';
  temp.textContent = p.temperature + '°' + p.temperatureUnit;

  var shortf = document.createElement('div');
  shortf.className = 'muted';
  shortf.textContent = p.shortForecast || '';

  var wind = document.createElement('div');
  wind.className = 'muted';
  wind.textContent = 'Wind: ' + (p.windSpeed || '—') + ' ' + (p.windDirection || '');

  var detail = document.createElement('div');
  detail.textContent = p.detailedForecast || '';

  div.appendChild(when);
  div.appendChild(temp);
  div.appendChild(shortf);
  div.appendChild(wind);
  div.appendChild(detail);
  return div;
}

// Clear the container and inject cards for each period
function renderForecast(periods){
  cards.innerHTML = '';
  for (var i = 0; i < periods.length; i++){
    cards.appendChild(makeCard(periods[i]));
  }
}


// Looks up forecast URL fetches forecast picks 7 daytime periods and renders cards
function doSearch(text){
  showError('');
  showStatus('Finding place…');
  cards.innerHTML = '';
  placeEl.textContent = '';
  coordsEl.textContent = '';

  geocode(text)
    .then(function(g){
      // Show resolved place and coords
      placeEl.textContent = g.label;
      coordsEl.textContent = 'Lat ' + g.lat.toFixed(4) + ', Lon ' + g.lon.toFixed(4);

      showStatus('Getting NOAA forecast…');
      // Lat/lon-forecast URL-forecast periods
      return getForecastUrl(g.lat, g.lon).then(function(url){
        return fetchForecast(url);
      });
    })
    .then(function(periods){
      showStatus('');
      var week = pickWeek(periods);
      if (!week.length){
        showError('No forecast periods returned. Try a nearby city.');
        return;
      }
      renderForecast(week);
    })
    .catch(function(err){
      // Any error shows here
      console.log(err);
      showStatus('');
      showError(err.message || 'Something went wrong.');
    });
}

// Use typed place on click
go.addEventListener('click', function(){
  var text = q.value.trim();
  if (!text){
    showError('Please type a place.');
    return;
  }
  doSearch(text);
});

// Browser geolocation to find current forecast on click
geo.addEventListener('click', function(){
  showError('');
  if (!navigator.geolocation){
    showError('Geolocation not supported in this browser.');
    return;
  }

  showStatus('Getting your location…');
  cards.innerHTML = '';

  navigator.geolocation.getCurrentPosition(function(pos){
    var lat = +pos.coords.latitude.toFixed(4);
    var lon = +pos.coords.longitude.toFixed(4);

    placeEl.textContent = 'Current location';
    coordsEl.textContent = 'Lat ' + lat.toFixed(4) + ', Lon ' + lon.toFixed(4);
    showStatus('Getting NOAA forecast…');

    // Same chain as typed search but from device location
    getForecastUrl(lat, lon)
      .then(fetchForecast)
      .then(function(periods){
        showStatus('');
        var week = pickWeek(periods);
        if (!week.length){
          showError('No forecast periods here.');
          return;
        }
        renderForecast(week);
      })
      .catch(function(err){
        console.log(err);
        showStatus('');
        showError(err.message || 'Could not load forecast for your location.');
      });

  }, function(){
    // User denied or timed out
    showStatus('');
    showError('Could not get your location.');
  }, { timeout: 8000 });
});

// Enter triggers the search button
q.addEventListener('keydown', function(e){
  if (e.key === 'Enter'){
    e.preventDefault();
    go.click();
  }
});
