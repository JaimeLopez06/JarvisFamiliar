(function () {
  "use strict";

  var monthOffset = 0;
  var selectedCalendarDate = window.AppUtils.dateKey(new Date());
  var menuDayOffset = 0;
  var photoIndex = 0;
  var photoTimer = null;
  var idleTimer = null;
  var screensaverActive = false;
  var activityListenersStarted = false;
  var weatherFetchedAt = 0;
  var weatherCodes = {
    0: ["Despejado", "☀"], 1: ["Mayormente despejado", "☀"], 2: ["Parcialmente nublado", "⛅"],
    3: ["Nublado", "☁"], 45: ["Niebla", "≋"], 48: ["Niebla", "≋"],
    51: ["Llovizna", "☂"], 53: ["Llovizna", "☂"], 55: ["Llovizna", "☂"],
    61: ["Lluvia", "☂"], 63: ["Lluvia", "☂"], 65: ["Lluvia intensa", "☂"],
    71: ["Nieve", "❄"], 73: ["Nieve", "❄"], 75: ["Nieve intensa", "❄"],
    80: ["Chubascos", "☂"], 81: ["Chubascos", "☂"], 82: ["Tormenta", "⚡"],
    95: ["Tormenta", "⚡"], 96: ["Tormenta", "⚡"], 99: ["Tormenta", "⚡"]
  };

  function dateFromKey(key) {
    var parts = key.split("-");
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function assignedMembers(data, record) {
    var memberIds = record && Array.isArray(record.assigned_to_members) ?
      record.assigned_to_members : (record && record.assigned_to ? [record.assigned_to] : []);
    return data.members.filter(function (member) { return memberIds.indexOf(member.id) !== -1; });
  }

  function appendAssignmentLabels(container, data, record) {
    var members = assignedMembers(data, record);
    if (!members.length) {
      var family = document.createElement("span");
      family.className = "assignee-label is-family";
      family.textContent = "Familia";
      container.appendChild(family);
      return;
    }
    members.forEach(function (member) {
      var label = document.createElement("span");
      label.className = "assignee-label";
      var dot = document.createElement("i");
      dot.style.backgroundColor = member.color;
      var name = document.createElement("span");
      name.textContent = member.name;
      label.appendChild(dot);
      label.appendChild(name);
      container.appendChild(label);
    });
  }

  function makeCalendar(data) {
    var base = new Date();
    var first = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
    var offset = (first.getDay() + 6) % 7;
    var days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    document.getElementById("calendar-month").textContent =
      first.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
    var grid = document.getElementById("calendar-grid");
    grid.textContent = "";
    var todayKey = window.AppUtils.dateKey(new Date());
    for (var blank = 0; blank < offset; blank += 1) {
      var empty = document.createElement("span");
      empty.className = "calendar-day is-empty";
      grid.appendChild(empty);
    }
    for (var day = 1; day <= days; day += 1) {
      var key = window.AppUtils.dateKey(new Date(first.getFullYear(), first.getMonth(), day));
      var matching = data.events.filter(function (event) { return event.event_date === key; });
      var cell = document.createElement("button");
      cell.type = "button";
      cell.className = "calendar-day" + (key === todayKey ? " is-today" : "") +
        (key === selectedCalendarDate ? " is-selected" : "");
      cell.setAttribute("aria-label", dateFromKey(key).toLocaleDateString("es-ES", {
        weekday: "long", day: "numeric", month: "long", year: "numeric"
      }) + (matching.length ? ", " + matching.length + (matching.length === 1 ? " evento" : " eventos") : ""));
      cell.setAttribute("aria-pressed", key === selectedCalendarDate ? "true" : "false");
      (function (dateKey) {
        cell.addEventListener("click", function () {
          selectedCalendarDate = dateKey;
          if (window.AppState && window.AppState.data) { renderDashboard(window.AppState.data); }
        });
      }(key));
      var number = document.createElement("span");
      number.className = "day-number";
      number.textContent = day;
      cell.appendChild(number);
      if (matching.length) {
        var dots = document.createElement("span");
        dots.className = "day-dots";
        var dotsAdded = 0;
        matching.forEach(function (event) {
          var members = assignedMembers(data, event);
          if (!members.length && dotsAdded < 4) {
            var familyDot = document.createElement("i");
            familyDot.style.backgroundColor = "#899b8b";
            familyDot.title = event.title + " · Familia";
            dots.appendChild(familyDot);
            dotsAdded += 1;
          }
          members.forEach(function (member) {
            if (dotsAdded >= 4) { return; }
            var dot = document.createElement("i");
            dot.style.backgroundColor = member.color;
            dot.title = event.title + " · " + member.name;
            dots.appendChild(dot);
            dotsAdded += 1;
          });
        });
        cell.appendChild(dots);
        cell.title = matching.map(function (event) { return event.title; }).join(", ");
      }
      grid.appendChild(cell);
    }
    var legend = document.getElementById("calendar-legend");
    legend.textContent = "";
    data.members.forEach(function (member) {
      var item = document.createElement("span");
      item.className = "legend-item";
      var dot = document.createElement("i");
      dot.style.backgroundColor = member.color;
      item.appendChild(dot);
      item.appendChild(document.createTextNode(member.name));
      legend.appendChild(item);
    });
  }

  function renderUpcoming(data) {
    var events = data.events.filter(function (event) { return event.event_date === selectedCalendarDate; })
      .sort(function (a, b) { return (a.event_time || "").localeCompare(b.event_time || ""); });
    var list = document.getElementById("upcoming-events");
    var selectedDate = dateFromKey(selectedCalendarDate);
    document.getElementById("calendar-selected-date").textContent =
      selectedDate.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    list.textContent = "";
    if (!events.length) {
      list.appendChild(window.AppUtils.emptyMessage("No hay eventos para este día."));
      return;
    }
    events.forEach(function (event) {
      var row = document.createElement("div");
      row.className = "upcoming-item";
      var date = document.createElement("span");
      date.className = "upcoming-date";
      date.textContent = event.event_time ? event.event_time.slice(0, 5) : "Todo el día";
      var title = document.createElement("strong");
      title.textContent = event.title;
      var member = document.createElement("span");
      member.className = "upcoming-member";
      appendAssignmentLabels(member, data, event);
      row.appendChild(date);
      row.appendChild(title);
      row.appendChild(member);
      list.appendChild(row);
    });
  }

  function renderMenuDay(data) {
    var date = new Date();
    date.setDate(date.getDate() + menuDayOffset);
    var key = window.AppUtils.dateKey(date);
    var menu = data.menus.filter(function (item) { return item.menu_date === key; })[0];
    document.getElementById("dashboard-menu-date").textContent =
      date.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
    document.getElementById("dashboard-lunch").textContent = menu && menu.lunch ? menu.lunch : "Sin plan todavía";
    document.getElementById("dashboard-dinner").textContent = menu && menu.dinner ? menu.dinner : "Sin plan todavía";
  }

  function renderDashboard(data) {
    makeCalendar(data);
    renderUpcoming(data);
    renderMenuDay(data);
    var responsible = window.AppUtils.dailyResponsible(data, new Date());
    document.getElementById("dashboard-calendar-responsible-name").textContent = responsible.name;
    document.querySelector(".ipad-dashboard .calendar-responsible .responsible-dot").style.backgroundColor = responsible.color;
    var tasks = data.tasks.filter(function (task) { return !task.completed; })
      .sort(function (a, b) { return a.due_date.localeCompare(b.due_date); }).slice(0, 8);
    document.getElementById("task-count").textContent = tasks.length + (tasks.length === 1 ? " pendiente" : " pendientes");
    var taskList = document.getElementById("dashboard-tasks");
    taskList.textContent = "";
    if (!tasks.length) { taskList.appendChild(window.AppUtils.emptyMessage("¡Todo hecho por ahora!")); }
    tasks.forEach(function (task) {
      var row = document.createElement("div");
      row.className = "dashboard-task";
      var marker = document.createElement("span");
      marker.className = "task-marker";
      var body = document.createElement("div");
      body.className = "dashboard-task-body";
      var title = document.createElement("strong");
      title.textContent = task.title;
      var detail = document.createElement("span");
      detail.className = "dashboard-task-assignees";
      appendAssignmentLabels(detail, data, task);
      detail.appendChild(document.createTextNode(" · " +
        dateFromKey(task.due_date).toLocaleDateString("es-ES", { day: "numeric", month: "short" })));
      body.appendChild(title);
      body.appendChild(detail);
      row.appendChild(marker);
      row.appendChild(body);
      taskList.appendChild(row);
    });
    renderPhotos(data.photos);
  }

  function renderPhotos(photos) {
    var stage = document.getElementById("photo-stage");
    if (!photos || !photos.length) {
      stage.textContent = "";
      var placeholder = document.createElement("div");
      placeholder.className = "photo-placeholder";
      var heart = document.createElement("span");
      heart.textContent = "♡";
      var text = document.createElement("p");
      text.textContent = "Añade la primera foto desde tu móvil";
      placeholder.appendChild(heart);
      placeholder.appendChild(text);
      stage.appendChild(placeholder);
      renderScreensaverPhoto(photos);
      return;
    }
    photoIndex = photoIndex % photos.length;
    var image = document.createElement("img");
    image.className = "family-photo";
    image.src = photos[photoIndex].url;
    image.alt = "Recuerdo familiar";
    image.loading = "lazy";
    image.onerror = function () {
      stage.textContent = "No se pudo cargar esta foto.";
    };
    stage.textContent = "";
    stage.appendChild(image);
    renderScreensaverPhoto(photos);
  }

  function renderScreensaverPhoto(photos) {
    var image = document.getElementById("screensaver-photo");
    if (!photos || !photos.length) {
      image.removeAttribute("src");
      image.hidden = true;
      return;
    }
    image.hidden = false;
    image.src = photos[photoIndex % photos.length].url;
  }

  function refreshClock() {
    var now = new Date();
    var time = now.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    var date = now.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    document.getElementById("clock").textContent = time;
    document.getElementById("today-date").textContent = date;
    document.getElementById("screensaver-clock").textContent = time;
    document.getElementById("screensaver-date").textContent = date;
  }

  function refreshScreensaverWeather() {
    document.getElementById("screensaver-weather-icon").textContent =
      document.getElementById("weather-icon").textContent;
    document.getElementById("screensaver-weather-temperature").textContent =
      document.getElementById("weather-temperature").textContent;
    document.getElementById("screensaver-weather-description").textContent =
      document.getElementById("weather-description").textContent;
  }

  function getWeatherData(url) {
    if (window.fetch) {
      return window.fetch(url).then(function (response) {
        if (!response.ok) { throw new Error("No se pudo consultar el tiempo (" + response.status + ")."); }
        return response.json();
      });
    }
    return new Promise(function (resolve, reject) {
      var request = new XMLHttpRequest();
      request.open("GET", url, true);
      request.timeout = 15000;
      request.onreadystatechange = function () {
        if (request.readyState !== 4) { return; }
        if (request.status < 200 || request.status >= 300) {
          reject(new Error("No se pudo consultar el tiempo (" + request.status + ")."));
          return;
        }
        try {
          resolve(JSON.parse(request.responseText));
        } catch (error) {
          reject(new Error("La respuesta del tiempo no es válida."));
        }
      };
      request.onerror = function () { reject(new Error("No se pudo conectar con el servicio del tiempo.")); };
      request.ontimeout = function () { reject(new Error("La consulta del tiempo ha superado el tiempo de espera.")); };
      request.send();
    });
  }

  function loadWeather(force) {
    var config = window.APP_CONFIG.weather;
    if (!force && Date.now() - weatherFetchedAt < 900000) { return; }
    weatherFetchedAt = Date.now();
    document.getElementById("weather-place").textContent = config.place || "En casa";
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(config.latitude) +
      "&longitude=" + encodeURIComponent(config.longitude) + "&current=temperature_2m,weather_code&timezone=auto";
    getWeatherData(url).then(function (result) {
      var current = result.current;
      var summary = weatherCodes[current.weather_code] || ["Estado del tiempo", "☁"];
      document.getElementById("weather-temperature").textContent = Math.round(current.temperature_2m) + "°";
      document.getElementById("weather-icon").textContent = summary[1];
      document.getElementById("weather-description").textContent = summary[0];
      refreshScreensaverWeather();
    }).catch(function (error) {
      document.getElementById("weather-description").textContent = "Tiempo no disponible";
      refreshScreensaverWeather();
      console.warn("No se pudo actualizar el tiempo.", error);
    });
  }

  function canShowScreensaver() {
    var appContent = document.getElementById("app-content");
    return !!(window.AppState && window.AppState.data && appContent && !appContent.hidden);
  }

  function setScreensaverActive(active) {
    screensaverActive = active;
    if (active) { document.body.classList.add("screensaver-active"); }
    else { document.body.classList.remove("screensaver-active"); }
    document.getElementById("ipad-screensaver").hidden = !active;
    if (active) {
      refreshClock();
      refreshScreensaverWeather();
      var photos = window.AppState && window.AppState.data ? window.AppState.data.photos : [];
      renderScreensaverPhoto(photos);
    }
  }

  function scheduleScreensaver() {
    if (idleTimer) { clearTimeout(idleTimer); }
    idleTimer = null;
    if (!canShowScreensaver()) {
      setScreensaverActive(false);
      return;
    }
    idleTimer = setTimeout(function () {
      idleTimer = null;
      setScreensaverActive(true);
    }, 2 * 60 * 1000);
  }

  function handleActivity() {
    if (screensaverActive) {
      setScreensaverActive(false);
    }
    scheduleScreensaver();
  }

  function handleViewportChange() {
    scheduleScreensaver();
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      if (idleTimer) { clearTimeout(idleTimer); }
      idleTimer = null;
      setScreensaverActive(false);
    } else {
      scheduleScreensaver();
    }
  }

  function startIdleScreensaver() {
    if (!activityListenersStarted) {
      activityListenersStarted = true;
      document.addEventListener("touchstart", handleActivity, false);
      document.addEventListener("mousedown", handleActivity, false);
      document.addEventListener("mousemove", handleActivity, false);
      document.addEventListener("keydown", handleActivity, false);
      document.addEventListener("click", handleActivity, false);
      document.addEventListener("scroll", handleActivity, true);
      document.addEventListener("input", handleActivity, false);
      document.addEventListener("visibilitychange", handleVisibilityChange, false);
      window.addEventListener("resize", handleViewportChange, false);
      window.addEventListener("orientationchange", handleViewportChange, false);
    }
    if (!idleTimer && !screensaverActive) { scheduleScreensaver(); }
  }

  function stopIdleScreensaver() {
    if (idleTimer) { clearTimeout(idleTimer); }
    idleTimer = null;
    setScreensaverActive(false);
  }

  function startPhotoRotation() {
    if (photoTimer) { clearInterval(photoTimer); }
    photoTimer = setInterval(function () {
      var photos = window.AppState && window.AppState.data ? window.AppState.data.photos : [];
      if (photos && photos.length > 1) {
        photoIndex = (photoIndex + 1) % photos.length;
        renderPhotos(photos);
      }
    }, 7 * 60 * 1000);
  }

  document.getElementById("month-prev").addEventListener("click", function () {
    monthOffset -= 1;
    var previousMonth = new Date(new Date().getFullYear(), new Date().getMonth() + monthOffset, 1);
    selectedCalendarDate = window.AppUtils.dateKey(previousMonth);
    if (window.AppState) { renderDashboard(window.AppState.data); }
  });
  document.getElementById("month-next").addEventListener("click", function () {
    monthOffset += 1;
    var nextMonth = new Date(new Date().getFullYear(), new Date().getMonth() + monthOffset, 1);
    selectedCalendarDate = window.AppUtils.dateKey(nextMonth);
    if (window.AppState) { renderDashboard(window.AppState.data); }
  });
  document.getElementById("dashboard-menu-prev").addEventListener("click", function () {
    menuDayOffset -= 1;
    if (window.AppState && window.AppState.data) { renderMenuDay(window.AppState.data); }
  });
  document.getElementById("dashboard-menu-next").addEventListener("click", function () {
    menuDayOffset += 1;
    if (window.AppState && window.AppState.data) { renderMenuDay(window.AppState.data); }
  });

  window.IpadView = {
    render: renderDashboard,
    refreshClock: refreshClock,
    loadWeather: loadWeather,
    startPhotoRotation: startPhotoRotation,
    startIdleScreensaver: startIdleScreensaver,
    stopIdleScreensaver: stopIdleScreensaver
  };
}());
