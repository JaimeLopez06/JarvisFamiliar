(function () {
  "use strict";

  var refreshTimer = null;
  var realtimeChannel = null;
  var refreshInProgress = false;
  var toastTimer = null;
  var dailyReminderStorageKey = "panel-familiar-daily-reminder";
  var recurringTasksStorageKey = "panel-familiar-recurring-tasks-generated";
  var nativeFullscreenRequested = false;

  function dateKey(date) {
    var year = date.getFullYear();
    var month = String(date.getMonth() + 1);
    var day = String(date.getDate());
    return year + "-" + (month.length < 2 ? "0" : "") + month + "-" + (day.length < 2 ? "0" : "") + day;
  }

  function emptyMessage(text) {
    var message = document.createElement("p");
    message.className = "empty-message";
    message.textContent = text;
    return message;
  }

  function dailyResponsible(data, date) {
    var memberId = date.getDate() % 2 === 1 ? "member-1" : "member-4";
    var fallbackName = date.getDate() % 2 === 1 ? "Alicia" : "Jaime";
    var member = (data.members || []).filter(function (item) { return item.id === memberId; })[0];
    return {
      name: member ? member.name : fallbackName,
      color: member ? member.color : "#8a6343"
    };
  }

  function setStatus(text, className) {
    var status = document.getElementById("connection-status");
    status.textContent = text;
    status.className = "connection-status " + className;
  }

  function setSignedIn(isSignedIn) {
    document.getElementById("auth-panel").hidden = isSignedIn;
    document.getElementById("app-content").hidden = !isSignedIn;
    document.getElementById("logout-button").hidden = !isSignedIn;
    if (!isSignedIn) {
      document.getElementById("family-background").hidden = true;
      document.getElementById("family-background-image").removeAttribute("src");
    }
  }

  function setSessionProfile(session) {
    var user = session && session.user;
    var metadata = user && user.user_metadata;
    window.AppState.authMemberId = metadata && metadata.family_member_id ? metadata.family_member_id : null;
  }

  function toast(message) {
    var element = document.getElementById("toast");
    element.textContent = message;
    element.classList.add("is-visible");
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { element.classList.remove("is-visible"); }, 2600);
  }

  function setFullscreenMode(active) {
    if (active) { document.body.classList.add("page-fullscreen"); }
    else { document.body.classList.remove("page-fullscreen"); }
    var button = document.getElementById("fullscreen-toggle");
    button.setAttribute("aria-pressed", active ? "true" : "false");
    document.getElementById("fullscreen-toggle-label").textContent =
      active ? "Salir de pantalla completa" : "Pantalla completa";
    button.setAttribute("aria-label", active ? "Salir de pantalla completa" : "Pantalla completa");
    button.title = active ? "Salir de pantalla completa" : "Pantalla completa";
  }

  function toggleFullscreen() {
    var isActive = document.body.classList.contains("page-fullscreen");
    if (isActive) {
      var exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFullscreen && (document.fullscreenElement || document.webkitFullscreenElement)) {
        exitFullscreen.call(document);
      }
      nativeFullscreenRequested = false;
      setFullscreenMode(false);
      return;
    }

    setFullscreenMode(true);
    var root = document.documentElement;
    var requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!requestFullscreen) {
      toast("Este navegador no puede ocultar sus barras. Añade el panel a la pantalla de inicio para una vista más limpia.");
      return;
    }

    nativeFullscreenRequested = true;
    try {
      var request = requestFullscreen.call(root);
      if (request && typeof request.catch === "function") {
        request.catch(function () {
          nativeFullscreenRequested = false;
          console.warn("El navegador rechazó el modo de pantalla completa.");
          toast("El navegador no permitió ocultar sus barras; se ha activado la vista ampliada.");
        });
      }
    } catch (error) {
      nativeFullscreenRequested = false;
      console.warn("No se pudo activar el modo de pantalla completa.", error);
      toast("El navegador no permitió ocultar sus barras; se ha activado la vista ampliada.");
    }
  }

  function handleFullscreenChange() {
    var browserFullscreen = document.fullscreenElement || document.webkitFullscreenElement;
    if (!browserFullscreen && nativeFullscreenRequested) {
      nativeFullscreenRequested = false;
      setFullscreenMode(false);
    }
  }

  function showDailyReminder(data) {
    if (document.hidden || document.visibilityState === "hidden") { return; }
    var now = new Date();
    if (now.getHours() < 20 || (now.getHours() === 20 && now.getMinutes() < 30)) { return; }

    var tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var tomorrowKey = dateKey(tomorrow);
    var events = data.events.filter(function (event) {
      return event.event_date === tomorrowKey && event.notify_day_before !== false;
    }).sort(function (left, right) {
      var timeOrder = (left.event_time || "").localeCompare(right.event_time || "");
      return timeOrder || left.title.localeCompare(right.title);
    });
    var signature = tomorrowKey + "|" + JSON.stringify(events.map(function (event) {
      var assignedMembers = event.assigned_to_members ||
        (event.assigned_to ? [event.assigned_to] : []);
      return [
        event.id,
        event.title,
        event.event_time || "",
        assignedMembers.slice().sort()
      ];
    }));

    var reminder = document.getElementById("daily-reminder");
    var storageKey = dailyReminderStorageKey + "-" + (window.AppState.authMemberId || "shared");
    if (localStorage.getItem(storageKey) === signature) {
      if (!events.length) { reminder.hidden = true; }
      return;
    }
    if (!events.length) {
      localStorage.setItem(storageKey, signature);
      reminder.hidden = true;
      return;
    }

    localStorage.setItem(storageKey, signature);
    document.getElementById("daily-reminder-title").textContent = "Agenda de mañana";
    document.getElementById("daily-reminder-date").textContent =
      tomorrow.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    var eventList = document.getElementById("daily-reminder-events");
    eventList.textContent = "";
    events.forEach(function (event) {
      var item = document.createElement("li");
      var time = event.event_time ? event.event_time.slice(0, 5) : "Todo el día";
      var memberIds = event.assigned_to_members ||
        (event.assigned_to ? [event.assigned_to] : []);
      var memberNames = data.members.filter(function (member) {
        return memberIds.indexOf(member.id) !== -1;
      }).map(function (member) { return member.name; });
      item.textContent = time + " · " + event.title +
        (memberNames.length ? " — " + memberNames.join(", ") : " — Familia");
      eventList.appendChild(item);
    });
    reminder.hidden = false;
  }

  function renderAll() {
    if (!window.AppState.data) { return; }
    renderFamilyBackground();
    window.IpadView.render(window.AppState.data);
    window.MobileView.render(window.AppState.data);
  }

  function renderFamilyBackground() {
    var layer = document.getElementById("family-background");
    var image = document.getElementById("family-background-image");
    var backgroundPath = "images%20(1).jpg";
    if (image.getAttribute("data-background-path") !== backgroundPath) {
      image.setAttribute("data-background-path", backgroundPath);
      image.src = backgroundPath;
    }
    layer.hidden = false;
  }

  function refreshData(showError) {
    if (refreshInProgress) { return Promise.resolve(); }
    refreshInProgress = true;
    var todayKey = dateKey(new Date());
    var generateTasks = localStorage.getItem(recurringTasksStorageKey) === todayKey ?
      Promise.resolve() : window.FamilyData.ensureRecurringTasks().then(function () {
        localStorage.setItem(recurringTasksStorageKey, todayKey);
      });
    return generateTasks.then(function () {
      return window.FamilyData.readAll();
    }).then(function (data) {
      window.AppState.data = data;
      document.getElementById("data-error").hidden = true;
      renderAll();
      window.IpadView.startIdleScreensaver();
      showDailyReminder(data);
      setStatus("Sincronizado", "status-online");
    }).catch(function (error) {
      setStatus("Error de conexión", "status-error");
      var errorNotice = document.getElementById("data-error");
      errorNotice.textContent = "No se pudieron cargar los datos de Supabase: " + error.message;
      errorNotice.hidden = false;
      if (showError) { toast("No se pudieron cargar los datos: " + error.message); }
      console.error("Error al actualizar los datos familiares.", error);
      throw error;
    }).then(function (result) {
      refreshInProgress = false;
      return result;
    }, function (error) {
      refreshInProgress = false;
      throw error;
    });
  }

  function startSync() {
    window.FamilyData.removeSubscription(realtimeChannel);
    realtimeChannel = window.FamilyData.subscribe(function () {
      refreshData(false).catch(function () {});
    });
    window.IpadView.startIdleScreensaver();
    if (refreshTimer) { clearInterval(refreshTimer); }
    refreshTimer = setInterval(function () {
      refreshData(false).catch(function () {});
      if (window.AppState.data) { showDailyReminder(window.AppState.data); }
      window.IpadView.loadWeather(false);
    }, 30000);
  }

  function guardAction(promise, message) {
    return promise.then(function (result) {
      return refreshData(false).then(function () {
        if (message) { toast(message); }
        return result;
      });
    }).catch(function (error) {
      toast("No se pudo guardar: " + error.message);
      throw error;
    });
  }

  function guardAndNotify(promise, notification, successMessage) {
    return guardAction(promise, null).then(function (result) {
      return window.FamilyData.notifyFamilyChange(notification).then(function (response) {
        var recipientCount = response && response.sentTo;
        if (recipientCount) {
          toast(successMessage + ". Aviso enviado a " + recipientCount +
            (recipientCount === 1 ? " persona." : " personas."));
        } else {
          toast(successMessage + ". No hay otras cuentas familiares con correo vinculado.");
        }
      }).catch(function (error) {
        console.error("No se pudo enviar el aviso familiar por correo.", error);
        toast(successMessage + ", pero no se pudo enviar el aviso: " + error.message);
      }).then(function () {
        return result;
      });
    });
  }

  function itemById(items, id) {
    return (items || []).filter(function (item) { return item.id === id; })[0] || null;
  }

  window.AppActions = {
    saveEvent: function (event, id) {
      return guardAndNotify(window.FamilyData.saveEvent(event, id), {
        type: "event",
        action: id ? "updated" : "created",
        title: event.title,
        date: event.event_date,
        time: event.event_time,
        assignedTo: event.assigned_to_members || (event.assigned_to ? [event.assigned_to] : [])
      }, id ? "Evento actualizado" : "Evento añadido");
    },
    removeEvent: function (id) {
      if (!window.confirm("¿Quieres borrar este evento?")) { return Promise.resolve(); }
      var event = itemById(window.AppState.data && window.AppState.data.events, id);
      return guardAndNotify(window.FamilyData.deleteEvent(id), {
        type: "event",
        action: "deleted",
        title: event && event.title,
        date: event && event.event_date,
        time: event && event.event_time,
        assignedTo: event ? (event.assigned_to_members || (event.assigned_to ? [event.assigned_to] : [])) : []
      }, "Evento borrado");
    },
    saveTask: function (task, id) {
      if (id) { return guardAction(window.FamilyData.saveTask(task, id), "Tarea guardada."); }
      return guardAndNotify(window.FamilyData.saveTask(task, id), {
        type: "task",
        action: "created",
        title: task.title,
        date: task.due_date,
        assignedTo: task.assigned_to_members || (task.assigned_to ? [task.assigned_to] : [])
      }, "Tarea añadida");
    },
    toggleTask: function (task) {
      return guardAction(window.FamilyData.updateTask(task.id, { completed: !task.completed }),
        task.completed ? "Tarea pendiente." : "¡Tarea completada!");
    },
    removeTask: function (id) {
      if (!window.confirm("¿Quieres borrar esta tarea?")) { return Promise.resolve(); }
      return guardAction(window.FamilyData.deleteTask(id), "Tarea borrada.");
    },
    saveMenu: function (menu, id) {
      return guardAndNotify(window.FamilyData.saveMenu(menu, id), {
        type: "menu",
        action: "saved",
        date: menu.menu_date,
        lunch: menu.lunch,
        dinner: menu.dinner
      }, "Menú guardado");
    },
    removeMenu: function (id) {
      if (!window.confirm("¿Quieres borrar este menú?")) { return Promise.resolve(); }
      var menu = itemById(window.AppState.data && window.AppState.data.menus, id);
      return guardAndNotify(window.FamilyData.deleteMenu(id), {
        type: "menu",
        action: "deleted",
        date: menu && menu.menu_date
      }, "Menú borrado");
    },
    uploadPhoto: function (file) { return guardAction(window.FamilyData.uploadPhoto(file), "Foto subida."); },
    removePhoto: function (name) {
      if (!window.confirm("¿Quieres eliminar esta foto del álbum?")) { return Promise.resolve(); }
      return guardAction(window.FamilyData.deletePhoto(name), "Foto eliminada.");
    }
  };

  function login(event) {
    event.preventDefault();
    var button = event.target.querySelector("button[type=submit]");
    var message = document.getElementById("login-message");
    button.disabled = true;
    message.textContent = "Conectando…";
    message.classList.remove("is-error");
    window.FamilyData.signIn(
      document.getElementById("login-email").value.trim(),
      document.getElementById("login-password").value
    ).then(function (result) {
      setSessionProfile(result.session);
      message.textContent = "";
      setSignedIn(true);
      return refreshData(true);
    }).then(startSync).catch(function (error) {
      message.textContent = "No se pudo iniciar sesión. Revisa el correo y la contraseña.";
      message.classList.add("is-error");
      console.warn("Error de inicio de sesión.", error);
    }).then(function () { button.disabled = false; });
  }

  function logout() {
    var button = document.getElementById("logout-button");
    button.disabled = true;
    window.FamilyData.signOut().then(function () {
      window.FamilyData.removeSubscription(realtimeChannel);
      realtimeChannel = null;
      if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
      window.AppState.authMemberId = null;
      window.AppState.data = null;
      window.IpadView.stopIdleScreensaver();
      document.getElementById("daily-reminder").hidden = true;
      document.getElementById("data-error").hidden = true;
      setSignedIn(false);
      setStatus("Sesión cerrada", "status-waiting");
    }).catch(function (error) {
      toast("No se pudo cerrar la sesión: " + error.message);
      console.error("Error al cerrar la sesión.", error);
    }).then(function () {
      button.disabled = false;
    });
  }

  function initialize() {
    document.getElementById("login-form").addEventListener("submit", login);
    document.getElementById("logout-button").addEventListener("click", logout);
    document.getElementById("fullscreen-toggle").addEventListener("click", toggleFullscreen);
    document.getElementById("daily-reminder-close").addEventListener("click", function () {
      document.getElementById("daily-reminder").hidden = true;
    });
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && window.AppState.data) {
        showDailyReminder(window.AppState.data);
      }
    });
    window.IpadView.refreshClock();
    window.IpadView.loadWeather(true);
    setInterval(window.IpadView.refreshClock, 1000);
    window.IpadView.startPhotoRotation();
    document.getElementById("weather-place").textContent = window.APP_CONFIG.weather.place || "En casa";

    window.FamilyData.createClient().then(function (client) {
      if (!client) {
        document.getElementById("setup-notice").hidden = false;
        document.getElementById("auth-panel").hidden = true;
        document.getElementById("app-content").hidden = true;
        setStatus("Falta configurar Supabase", "status-waiting");
        return null;
      }
      document.getElementById("setup-notice").hidden = true;
      setStatus("Conectando…", "status-waiting");
      window.FamilyData.onAuthChange(function (session) {
        setSessionProfile(session);
        if (!session) {
          setSignedIn(false);
          window.IpadView.stopIdleScreensaver();
          document.getElementById("daily-reminder").hidden = true;
          window.FamilyData.removeSubscription(realtimeChannel);
          if (refreshTimer) { clearInterval(refreshTimer); }
          setStatus("Sesión cerrada", "status-waiting");
          return;
        }
        setSignedIn(true);
        refreshData(true).then(startSync).catch(function () {});
      });
      return window.FamilyData.getSession().then(function (result) {
        var session = result.session;
        setSessionProfile(session);
        setSignedIn(!!session);
        if (session) {
          return refreshData(true).then(startSync);
        }
        setStatus("Inicia sesión", "status-waiting");
        return null;
      });
    }).catch(function (error) {
      setStatus("Error de conexión", "status-error");
      document.getElementById("auth-panel").hidden = false;
      document.getElementById("app-content").hidden = true;
      document.getElementById("login-message").textContent = error.message;
      document.getElementById("login-message").classList.add("is-error");
      console.error("No se pudo inicializar Panel Familiar.", error);
    });
  }

  window.AppUtils = {
    dateKey: dateKey,
    emptyMessage: emptyMessage,
    dailyResponsible: dailyResponsible
  };
  window.AppState = { data: null, authMemberId: null };
  document.addEventListener("DOMContentLoaded", initialize);
}());
