(function () {
  "use strict";

  var currentTab = "hoy";
  var today = window.AppUtils.dateKey(new Date());
  var selectedCalendarDate = today;
  var menuDayOffset = 0;

  function dateFromKey(key) {
    var parts = key.split("-");
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function memberById(id) {
    return window.AppState.data.members.filter(function (member) { return member.id === id; })[0];
  }

  function dateLabel(key) {
    return dateFromKey(key).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
  }

  function getSelectedMenuDate() {
    var date = new Date();
    date.setDate(date.getDate() + menuDayOffset);
    return date;
  }

  function setMenuDayFromKey(key) {
    var target = dateFromKey(key);
    var base = new Date();
    target.setHours(0, 0, 0, 0);
    base.setHours(0, 0, 0, 0);
    menuDayOffset = Math.round((target.getTime() - base.getTime()) / 86400000);
  }

  function getWeekLabel(date) {
    var monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7);
    var sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return "Semana " + monday.toLocaleDateString("es-ES", { day: "numeric", month: "short" }) +
      " – " + sunday.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  }

  function makeMemberSelect(select, includeFamily) {
    select.textContent = "";
    if (includeFamily) {
      var familyOption = document.createElement("option");
      familyOption.value = "";
      familyOption.textContent = "Toda la familia";
      select.appendChild(familyOption);
    }
    window.AppState.data.members.forEach(function (member) {
      var option = document.createElement("option");
      option.value = member.id;
      option.textContent = member.name;
      select.appendChild(option);
    });
  }

  function getAssignedMemberIds(record) {
    if (record && Array.isArray(record.assigned_to_members)) {
      return record.assigned_to_members;
    }
    return record && record.assigned_to ? [record.assigned_to] : [];
  }

  function getCheckedMemberIds(containerId) {
    return Array.prototype.map.call(
      document.querySelectorAll("#" + containerId + " .member-checkbox:checked"),
      function (checkbox) { return checkbox.value; }
    );
  }

  function setCheckedMemberIds(containerId, memberIds) {
    var selectedIds = memberIds || [];
    Array.prototype.forEach.call(
      document.querySelectorAll("#" + containerId + " .member-checkbox"),
      function (checkbox) {
        checkbox.checked = selectedIds.indexOf(checkbox.value) !== -1;
      }
    );
  }

  function renderMemberCheckboxes(containerId, members, selectedIds) {
    var container = document.getElementById(containerId);
    container.textContent = "";
    members.forEach(function (member, index) {
      var label = document.createElement("label");
      label.className = "member-checkbox-option";
      label.htmlFor = containerId + "-" + index;
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = label.htmlFor;
      checkbox.className = "member-checkbox";
      checkbox.value = member.id;
      checkbox.checked = selectedIds.indexOf(member.id) !== -1;
      checkbox.setAttribute("aria-label", member.name);
      var color = document.createElement("span");
      color.className = "member-checkbox-color";
      color.style.backgroundColor = member.color;
      var name = document.createElement("span");
      name.textContent = member.name;
      label.appendChild(checkbox);
      label.appendChild(color);
      label.appendChild(name);
      container.appendChild(label);
    });
  }

  function createMemberTag(id) {
    var member = memberById(id);
    var tag = document.createElement("span");
    tag.className = "member-tag";
    if (member) {
      tag.textContent = member.name;
      tag.style.setProperty("--member-color", member.color);
    } else {
      tag.textContent = "Familia";
      tag.classList.add("family-tag");
    }
    return tag;
  }

  function appendMemberTags(container, memberIds) {
    if (!memberIds.length) {
      container.appendChild(createMemberTag(null));
      return;
    }
    memberIds.forEach(function (memberId) {
      container.appendChild(createMemberTag(memberId));
    });
  }

  function createAction(label, className, callback) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", callback);
    return button;
  }

  function makeEventCard(event, actions) {
    var card = document.createElement("article");
    card.className = "mobile-card";
    var content = document.createElement("div");
    content.className = "mobile-card-content";
    var heading = document.createElement("strong");
    heading.textContent = event.title;
    var meta = document.createElement("div");
    meta.className = "card-meta";
    meta.appendChild(document.createTextNode(dateLabel(event.event_date) + (event.event_time ? " · " + event.event_time : "") + " · "));
    appendMemberTags(meta, getAssignedMemberIds(event));
    content.appendChild(heading);
    content.appendChild(meta);
    card.appendChild(content);
    if (actions) {
      var buttons = document.createElement("div");
      buttons.className = "card-actions";
      buttons.appendChild(createAction("Editar", "small-button", function () { fillEventForm(event); }));
      buttons.appendChild(createAction("Borrar", "small-button danger-button", function () {
        window.AppActions.removeEvent(event.id);
      }));
      card.appendChild(buttons);
    }
    return card;
  }

  function makeTaskCard(task, actions) {
    var card = document.createElement("article");
    card.className = "mobile-card task-card" + (task.completed ? " is-complete" : "");
    var complete = createAction(task.completed ? "✓" : "", "complete-button", function () {
      window.AppActions.toggleTask(task);
    });
    complete.setAttribute("aria-label", task.completed ? "Marcar pendiente" : "Marcar completada");
    var content = document.createElement("div");
    content.className = "mobile-card-content";
    var heading = document.createElement("strong");
    heading.textContent = task.title;
    var meta = document.createElement("div");
    meta.className = "card-meta";
    meta.appendChild(document.createTextNode(dateLabel(task.due_date) + " · "));
    appendMemberTags(meta, getAssignedMemberIds(task));
    content.appendChild(heading);
    content.appendChild(meta);
    card.appendChild(complete);
    card.appendChild(content);
    if (actions) {
      var buttons = document.createElement("div");
      buttons.className = "card-actions";
      buttons.appendChild(createAction("Editar", "small-button", function () { fillTaskForm(task); }));
      buttons.appendChild(createAction("Borrar", "small-button danger-button", function () {
        window.AppActions.removeTask(task.id);
      }));
      card.appendChild(buttons);
    }
    return card;
  }

  function renderList(container, rows, cardFactory, emptyText) {
    container.textContent = "";
    if (!rows.length) {
      container.appendChild(window.AppUtils.emptyMessage(emptyText));
      return;
    }
    rows.forEach(function (row) { container.appendChild(cardFactory(row)); });
  }

  function renderSelectedDayEvents(data) {
    var dateInput = document.getElementById("calendar-selected-day");
    if (!dateInput.value) { dateInput.value = selectedCalendarDate; }
    selectedCalendarDate = dateInput.value;
    var events = data.events.filter(function (event) {
      return event.event_date === selectedCalendarDate;
    }).sort(function (a, b) {
      return (a.event_time || "").localeCompare(b.event_time || "");
    });
    renderList(document.getElementById("mobile-events"), events,
      function (event) { return makeEventCard(event, true); }, "No hay eventos para este día.");
  }

  function renderMenus(data) {
    var todayKey = window.AppUtils.dateKey(new Date());
    var date = getSelectedMenuDate();
    var key = window.AppUtils.dateKey(date);
    var menu = data.menus.filter(function (item) { return item.menu_date === key; })[0];
    var summary = document.getElementById("menu-day-summary");
    document.getElementById("menu-selected-date").textContent =
      (key === todayKey ? "Hoy · " : "") +
      date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    document.getElementById("menu-week-label").textContent = getWeekLabel(date);
    document.getElementById("menu-date").value = key;
    summary.textContent = "";

    [["lunch", "Comida", "☀", false], ["dinner", "Cena", "☾", true]].forEach(function (mealInfo) {
      var row = document.createElement("div");
      row.className = "meal";
      var icon = document.createElement("span");
      icon.className = "meal-icon" + (mealInfo[3] ? " dinner-icon" : "");
      icon.textContent = mealInfo[2];
      var content = document.createElement("div");
      var label = document.createElement("span");
      label.textContent = mealInfo[1];
      var value = document.createElement("strong");
      value.textContent = menu && menu[mealInfo[0]] ? menu[mealInfo[0]] : "Sin plan todavía";
      content.appendChild(label);
      content.appendChild(value);
      row.appendChild(icon);
      row.appendChild(content);
      summary.appendChild(row);
    });

    var actions = document.createElement("div");
    actions.className = "menu-summary-actions";
    actions.appendChild(createAction(menu ? "Editar menú" : "Añadir menú", "small-button", function () {
      populateMenuForm(key, menu);
      document.getElementById("menu-lunch").focus();
    }));
    if (menu) {
      actions.appendChild(createAction("Borrar", "small-button danger-button", function () {
        window.AppActions.removeMenu(menu.id);
      }));
    }
    summary.appendChild(actions);
  }

  function populateMenuForm(key, menu) {
    document.getElementById("menu-date").value = key;
    document.getElementById("menu-lunch").value = menu && menu.lunch ? menu.lunch : "";
    document.getElementById("menu-dinner").value = menu && menu.dinner ? menu.dinner : "";
  }

  function moveMenuDay(amount) {
    menuDayOffset += amount;
    if (window.AppState.data) {
      var key = window.AppUtils.dateKey(getSelectedMenuDate());
      var menu = window.AppState.data.menus.filter(function (item) { return item.menu_date === key; })[0];
      populateMenuForm(key, menu);
      renderMenus(window.AppState.data);
    } else {
      document.getElementById("menu-date").value = window.AppUtils.dateKey(getSelectedMenuDate());
    }
  }

  document.getElementById("menu-day-prev").addEventListener("click", function () { moveMenuDay(-1); });
  document.getElementById("menu-day-next").addEventListener("click", function () { moveMenuDay(1); });

  function renderPhotos(photos) {
    var grid = document.getElementById("mobile-photos");
    grid.textContent = "";
    if (!photos.length) {
      grid.appendChild(window.AppUtils.emptyMessage("Aún no hay fotos en el álbum."));
      return;
    }
    photos.forEach(function (photo) {
      var card = document.createElement("div");
      card.className = "photo-card";
      var image = document.createElement("img");
      image.src = photo.url;
      image.alt = "Foto familiar";
      image.loading = "lazy";
      var remove = createAction("Eliminar", "photo-delete-button", function () {
        window.AppActions.removePhoto(photo.name);
      });
      card.appendChild(image);
      card.appendChild(remove);
      grid.appendChild(card);
    });
  }

  function render(data) {
    var todayKey = window.AppUtils.dateKey(new Date());
    today = todayKey;
    var previousEventMembers = getCheckedMemberIds("event-member-options");
    var previousTaskMembers = getCheckedMemberIds("task-member-options");
    var menu = data.menus.filter(function (item) { return item.menu_date === todayKey; })[0];
    document.getElementById("mobile-today-date").textContent =
      new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    var responsible = window.AppUtils.dailyResponsible(data, new Date());
    document.getElementById("mobile-calendar-responsible-name").textContent = responsible.name;
    document.querySelector(".mobile-app .calendar-responsible .responsible-dot").style.backgroundColor = responsible.color;
    document.getElementById("mobile-lunch").textContent = menu && menu.lunch ? menu.lunch : "Sin plan todavía";
    document.getElementById("mobile-dinner").textContent = menu && menu.dinner ? menu.dinner : "Sin plan todavía";

    var memberSelect = document.getElementById("active-member");
    var accountMemberId = window.AppState.authMemberId;
    var activeId = accountMemberId || localStorage.getItem("panel-familiar-member");
    makeMemberSelect(memberSelect, false);
    if (data.members.some(function (member) { return member.id === activeId; })) {
      memberSelect.value = activeId;
    } else if (data.members.length) {
      memberSelect.value = data.members[0].id;
      localStorage.setItem("panel-familiar-member", memberSelect.value);
    }
    memberSelect.disabled = !!accountMemberId;
    memberSelect.title = accountMemberId ? "Perfil vinculado a esta cuenta" : "";
    renderMemberCheckboxes("event-member-options", data.members, previousEventMembers);
    var taskMembers = previousTaskMembers;
    if (!taskMembers.length && !document.getElementById("task-id").value && memberSelect.value) {
      taskMembers = [memberSelect.value];
    }
    renderMemberCheckboxes("task-member-options", data.members, taskMembers);

    var upcomingEvents = data.events.filter(function (event) { return event.event_date >= todayKey; })
      .sort(function (a, b) { return (a.event_date + (a.event_time || "")).localeCompare(b.event_date + (b.event_time || "")); });
    var tasks = data.tasks.slice().sort(function (a, b) {
      if (a.completed !== b.completed) { return a.completed ? 1 : -1; }
      return a.due_date.localeCompare(b.due_date);
    });
    renderSelectedDayEvents(data);
    renderList(document.getElementById("mobile-tasks"), tasks, function (task) { return makeTaskCard(task, true); }, "Aún no hay tareas.");
    renderList(document.getElementById("mobile-home-events"), upcomingEvents.slice(0, 3), function (event) { return makeEventCard(event, false); }, "No hay planes próximos.");
    renderList(document.getElementById("mobile-home-tasks"), tasks.filter(function (task) { return !task.completed; }).slice(0, 4),
      function (task) { return makeTaskCard(task, false); }, "¡Todo hecho por ahora!");
    renderMenus(data);
    renderPhotos(data.photos);
    if (!document.getElementById("event-date").value) { document.getElementById("event-date").value = todayKey; }
    if (!document.getElementById("task-date").value) { document.getElementById("task-date").value = todayKey; }
    if (!document.getElementById("menu-date").value) { document.getElementById("menu-date").value = todayKey; }
  }

  function switchTab(tab) {
    currentTab = tab;
    Array.prototype.forEach.call(document.querySelectorAll(".mobile-tab"), function (section) {
      section.hidden = section.getAttribute("data-tab-panel") !== tab;
    });
    Array.prototype.forEach.call(document.querySelectorAll(".nav-tab"), function (button) {
      var active = button.getAttribute("data-tab") === tab;
      if (active) {
        button.classList.add("is-active");
        button.setAttribute("aria-current", "page");
      } else {
        button.classList.remove("is-active");
        button.removeAttribute("aria-current");
      }
    });
    var content = document.getElementById("mobile-content");
    if (content) { content.scrollTop = 0; }
  }

  function fillEventForm(event) {
    document.getElementById("event-id").value = event.id;
    document.getElementById("event-name").value = event.title;
    document.getElementById("event-date").value = event.event_date;
    document.getElementById("event-time").value = event.event_time || "";
    document.getElementById("event-notify-day-before").checked = event.notify_day_before !== false;
    setCheckedMemberIds("event-member-options", getAssignedMemberIds(event));
    document.getElementById("event-form-title").textContent = "Editar evento";
    document.getElementById("event-cancel").hidden = false;
    switchTab("calendario");
    document.getElementById("event-name").focus();
  }

  function fillTaskForm(task) {
    document.getElementById("task-id").value = task.id;
    document.getElementById("task-name").value = task.title;
    document.getElementById("task-date").value = task.due_date;
    setCheckedMemberIds("task-member-options", getAssignedMemberIds(task));
    document.getElementById("task-form-title").textContent = "Editar tarea";
    document.getElementById("task-cancel").hidden = false;
    switchTab("tareas");
    document.getElementById("task-name").focus();
  }

  function resetEventForm() {
    document.getElementById("event-form").reset();
    document.getElementById("event-id").value = "";
    document.getElementById("event-date").value = window.AppUtils.dateKey(new Date());
    document.getElementById("event-notify-day-before").checked = true;
    document.getElementById("event-form-title").textContent = "Añadir evento";
    document.getElementById("event-cancel").hidden = true;
    setCheckedMemberIds("event-member-options", []);
  }

  function resetTaskForm() {
    document.getElementById("task-form").reset();
    document.getElementById("task-id").value = "";
    document.getElementById("task-date").value = window.AppUtils.dateKey(new Date());
    document.getElementById("task-form-title").textContent = "Añadir tarea";
    document.getElementById("task-cancel").hidden = true;
    var active = document.getElementById("active-member").value;
    setCheckedMemberIds("task-member-options", active ? [active] : []);
  }

  function showFormMessage(id, text, isError) {
    var message = document.getElementById(id);
    message.textContent = text;
    if (isError) { message.classList.add("is-error"); }
    else { message.classList.remove("is-error"); }
  }

  document.getElementById("event-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var id = document.getElementById("event-id").value || null;
    var payload = {
      title: document.getElementById("event-name").value.trim(),
      event_date: document.getElementById("event-date").value,
      event_time: document.getElementById("event-time").value || null,
      notify_day_before: document.getElementById("event-notify-day-before").checked,
      assigned_to_members: getCheckedMemberIds("event-member-options")
    };
    selectedCalendarDate = payload.event_date;
    document.getElementById("calendar-selected-day").value = selectedCalendarDate;
    window.AppActions.saveEvent(payload, id).then(function () {
      resetEventForm();
      showFormMessage("event-message", "Evento guardado.", false);
    }).catch(function (error) { showFormMessage("event-message", error.message, true); });
  });

  document.getElementById("task-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var id = document.getElementById("task-id").value || null;
    var existingTask = id ? window.AppState.data.tasks.filter(function (task) { return task.id === id; })[0] : null;
    var payload = {
      title: document.getElementById("task-name").value.trim(),
      due_date: document.getElementById("task-date").value,
      assigned_to_members: getCheckedMemberIds("task-member-options"),
      completed: existingTask ? existingTask.completed : false
    };
    if (!payload.assigned_to_members.length) {
      showFormMessage("task-message", "Selecciona al menos una persona.", true);
      return;
    }
    window.AppActions.saveTask(payload, id).then(function () {
      resetTaskForm();
      showFormMessage("task-message", "Tarea guardada.", false);
    }).catch(function (error) { showFormMessage("task-message", error.message, true); });
  });

  document.getElementById("menu-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var payload = {
      menu_date: document.getElementById("menu-date").value,
      lunch: document.getElementById("menu-lunch").value.trim(),
      dinner: document.getElementById("menu-dinner").value.trim()
    };
    setMenuDayFromKey(payload.menu_date);
    window.AppActions.saveMenu(payload, null).then(function () {
      showFormMessage("menu-message", "Menú guardado.", false);
    }).catch(function (error) { showFormMessage("menu-message", error.message, true); });
  });
  document.getElementById("menu-date").addEventListener("change", function (event) {
    if (!event.target.value) { return; }
    setMenuDayFromKey(event.target.value);
    if (window.AppState.data) {
      var menu = window.AppState.data.menus.filter(function (item) { return item.menu_date === event.target.value; })[0];
      populateMenuForm(event.target.value, menu);
      renderMenus(window.AppState.data);
    }
  });
  document.getElementById("calendar-selected-day").addEventListener("change", function (event) {
    if (!event.target.value || !window.AppState.data) { return; }
    selectedCalendarDate = event.target.value;
    renderSelectedDayEvents(window.AppState.data);
  });

  document.getElementById("photo-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var file = document.getElementById("photo-file").files[0];
    if (!file) { showFormMessage("photo-message", "Elige una imagen antes de subirla.", true); return; }
    if (file.size > 8 * 1024 * 1024) { showFormMessage("photo-message", "La imagen debe pesar 8 MB o menos.", true); return; }
    window.AppActions.uploadPhoto(file).then(function () {
      document.getElementById("photo-form").reset();
      showFormMessage("photo-message", "Foto subida.", false);
    }).catch(function (error) { showFormMessage("photo-message", error.message, true); });
  });

  document.getElementById("active-member").addEventListener("change", function (event) {
    localStorage.setItem("panel-familiar-member", event.target.value);
    if (!document.getElementById("task-id").value) {
      setCheckedMemberIds("task-member-options", event.target.value ? [event.target.value] : []);
    }
    if (window.AppState && window.AppState.data) { render(window.AppState.data); }
  });
  document.getElementById("event-cancel").addEventListener("click", resetEventForm);
  document.getElementById("task-cancel").addEventListener("click", resetTaskForm);
  document.getElementById("photo-file").addEventListener("change", function (event) {
    var file = event.target.files[0];
    if (file && file.size > 8 * 1024 * 1024) {
      showFormMessage("photo-message", "La imagen debe pesar 8 MB o menos.", true);
      event.target.value = "";
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll(".nav-tab"), function (button) {
    button.addEventListener("click", function () { switchTab(button.getAttribute("data-tab")); });
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-go-tab]"), function (button) {
    button.addEventListener("click", function () { switchTab(button.getAttribute("data-go-tab")); });
  });

  window.MobileView = { render: render, switchTab: switchTab, showFormMessage: showFormMessage };
}());
