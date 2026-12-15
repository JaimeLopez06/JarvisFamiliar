(function () {
  "use strict";

  var client = null;
  var legacyMode = false;
  var legacyAuthCallback = null;
  var legacySessionKey = "panel-familiar-supabase-session";

  function configured() {
    var config = window.APP_CONFIG || {};
    return config.supabaseUrl && config.supabaseAnonKey &&
      config.supabaseUrl.indexOf("TU-PROYECTO") === -1 &&
      config.supabaseAnonKey.indexOf("PEGA_AQUI") === -1;
  }

  function requireClient() {
    if (!client) {
      throw new Error("Configura la conexión a Supabase antes de usar la aplicación.");
    }
    return client;
  }

  function ensure(result) {
    if (result.error) {
      throw result.error;
    }
    return result.data;
  }

  function legacyUrl(path) {
    return window.APP_CONFIG.supabaseUrl.replace(/\/+$/, "") + path;
  }

  function legacyStoredSession() {
    var value = window.localStorage.getItem(legacySessionKey);
    if (!value) { return null; }
    try {
      return JSON.parse(value);
    } catch (error) {
      window.localStorage.removeItem(legacySessionKey);
      return null;
    }
  }

  function legacySaveSession(session) {
    if (session && !session.expires_at && session.expires_in) {
      session.expires_at = Math.floor(Date.now() / 1000) + Number(session.expires_in);
    }
    window.localStorage.setItem(legacySessionKey, JSON.stringify(session));
    return session;
  }

  function legacyClearSession() {
    window.localStorage.removeItem(legacySessionKey);
  }

  function legacyRequest(path, method, body, session, headers, rawBody) {
    return new Promise(function (resolve, reject) {
      var request = new XMLHttpRequest();
      request.open(method, legacyUrl(path), true);
      request.timeout = 30000;
      request.setRequestHeader("apikey", window.APP_CONFIG.supabaseAnonKey);
      request.setRequestHeader("Authorization", "Bearer " +
        (session && session.access_token ? session.access_token : window.APP_CONFIG.supabaseAnonKey));
      request.setRequestHeader("Accept", "application/json");
      if (body !== null && body !== undefined && !rawBody) {
        request.setRequestHeader("Content-Type", "application/json");
      }
      Object.keys(headers || {}).forEach(function (name) {
        request.setRequestHeader(name, headers[name]);
      });
      request.onreadystatechange = function () {
        if (request.readyState !== 4) { return; }
        var responseBody = null;
        if (request.responseText) {
          try {
            responseBody = JSON.parse(request.responseText);
          } catch (parseError) {
            responseBody = request.responseText;
          }
        }
        if (request.status >= 200 && request.status < 300) {
          resolve(responseBody);
          return;
        }
        var message = responseBody && (responseBody.message || responseBody.msg ||
          responseBody.error_description || responseBody.error);
        reject(new Error(message || "Error de Supabase (" + request.status + ")."));
      };
      request.onerror = function () { reject(new Error("No se pudo conectar con Supabase.")); };
      request.ontimeout = function () { reject(new Error("La conexión con Supabase ha superado el tiempo de espera.")); };
      if (body === null || body === undefined) {
        request.send();
      } else if (rawBody) {
        request.send(body);
      } else {
        request.send(JSON.stringify(body));
      }
    });
  }

  function legacyRefreshSession(session) {
    return legacyRequest("/auth/v1/token?grant_type=refresh_token", "POST", {
      refresh_token: session.refresh_token
    }, null).then(function (refreshed) {
      return legacySaveSession(refreshed);
    }).catch(function (error) {
      legacyClearSession();
      throw error;
    });
  }

  function legacyValidSession() {
    var session = legacyStoredSession();
    if (!session) { return Promise.resolve(null); }
    if (session.expires_at && session.expires_at > Math.floor(Date.now() / 1000) + 60) {
      return Promise.resolve(session);
    }
    if (!session.refresh_token) {
      legacyClearSession();
      return Promise.resolve(null);
    }
    return legacyRefreshSession(session);
  }

  function legacyRequireSession() {
    return legacyValidSession().then(function (session) {
      if (!session || !session.access_token) {
        throw new Error("Inicia sesión para consultar los datos familiares.");
      }
      return session;
    });
  }

  function legacyTablePath(table, query) {
    return "/rest/v1/" + table + "?" + query;
  }

  function legacyReadPhotos(session) {
    return legacyRequest("/storage/v1/object/list/" + encodeURIComponent(window.APP_CONFIG.photoBucket),
      "POST", {
        prefix: "",
        limit: 100,
        offset: 0,
        sortBy: { column: "created_at", order: "desc" }
      }, session).then(function (files) {
      var photos = (files || []).filter(function (file) {
        return file.name && file.name.charAt(0) !== ".";
      });
      return Promise.all(photos.map(function (file) {
        var path = file.name.split("/").map(encodeURIComponent).join("/");
        return legacyRequest("/storage/v1/object/sign/" +
          encodeURIComponent(window.APP_CONFIG.photoBucket) + "/" + path,
        "POST", { expiresIn: 3600 }, session).then(function (result) {
          var signedUrl = result.signedURL || result.signedUrl;
          if (!signedUrl) { throw new Error("Supabase no devolvió el enlace de la foto."); }
          if (signedUrl.indexOf("http") !== 0) {
            signedUrl = legacyUrl("/storage/v1" +
              (signedUrl.charAt(0) === "/" ? "" : "/") + signedUrl);
          }
          return { name: file.name, url: signedUrl, created_at: file.created_at };
        });
      }));
    });
  }

  function legacyReadAll() {
    return legacyRequireSession().then(function (session) {
      return Promise.all([
        legacyRequest(legacyTablePath("family_members", "select=*&order=created_at.asc"), "GET", null, session),
        legacyRequest(legacyTablePath("calendar_events", "select=*&order=event_date.asc"), "GET", null, session),
        legacyRequest(legacyTablePath("family_tasks", "select=*&order=due_date.asc"), "GET", null, session),
        legacyRequest(legacyTablePath("daily_menus", "select=*&order=menu_date.asc"), "GET", null, session),
        legacyRequest(legacyTablePath("calendar_event_assignees", "select=event_id,member_id"), "GET", null, session),
        legacyRequest(legacyTablePath("family_task_assignees", "select=task_id,member_id"), "GET", null, session),
        legacyReadPhotos(session)
      ]).then(function (results) {
        return {
          members: results[0],
          events: attachAssignees(results[1], results[4], "event_id"),
          tasks: attachAssignees(results[2], results[5], "task_id"),
          menus: results[3],
          photos: results[6]
        };
      });
    });
  }

  function attachAssignees(records, assignmentRows, foreignKey) {
    var assignmentsByRecord = {};
    (assignmentRows || []).forEach(function (row) {
      if (!assignmentsByRecord[row[foreignKey]]) { assignmentsByRecord[row[foreignKey]] = []; }
      assignmentsByRecord[row[foreignKey]].push(row.member_id);
    });
    (records || []).forEach(function (record) {
      var assignedMembers = assignmentsByRecord[record.id];
      record.assigned_to_members = assignedMembers && assignedMembers.length ?
        assignedMembers : (record.assigned_to ? [record.assigned_to] : []);
    });
    return records;
  }

  function selectedMemberIds(record) {
    if (record && Array.isArray(record.assigned_to_members)) {
      return record.assigned_to_members.slice();
    }
    return record && record.assigned_to ? [record.assigned_to] : [];
  }

  function assignmentPayload(record, memberIds) {
    var payload = {};
    Object.keys(record).forEach(function (key) {
      if (key !== "assigned_to_members") { payload[key] = record[key]; }
    });
    payload.assigned_to = memberIds.length ? memberIds[0] : null;
    return payload;
  }

  function syncAssignees(table, foreignKey, recordId, memberIds) {
    if (legacyMode) {
      return legacyRequireSession().then(function (session) {
        return legacyRequest("/rest/v1/" + table + "?" + foreignKey + "=eq." +
          encodeURIComponent(recordId), "DELETE", null, session).then(function () {
          if (!memberIds.length) { return; }
          var rows = memberIds.map(function (memberId) {
            var row = {};
            row[foreignKey] = recordId;
            row.member_id = memberId;
            return row;
          });
          return legacyRequest("/rest/v1/" + table, "POST", rows, session);
        });
      });
    }

    var activeClient = requireClient();
    return activeClient.from(table).delete().eq(foreignKey, recordId).then(function (result) {
      ensure(result);
      if (!memberIds.length) { return; }
      var rows = memberIds.map(function (memberId) {
        var row = {};
        row[foreignKey] = recordId;
        row.member_id = memberId;
        return row;
      });
      return activeClient.from(table).insert(rows).then(ensure);
    });
  }

  function saveAssignedRecord(table, assignmentTable, foreignKey, record, id, required) {
    var memberIds = selectedMemberIds(record);
    if (required && !memberIds.length) {
      return Promise.reject(new Error("Selecciona al menos una persona para asignar la tarea."));
    }
    var payload = assignmentPayload(record, memberIds);
    var saveRecord;
    if (legacyMode) {
      saveRecord = legacySave(table, payload, id);
    } else {
      var activeClient = requireClient();
      var query = id ? activeClient.from(table).update(payload).eq("id", id) :
        activeClient.from(table).insert(payload);
      saveRecord = query.select().single().then(ensure);
    }
    return saveRecord.then(function (savedRecord) {
      return syncAssignees(assignmentTable, foreignKey, savedRecord.id, memberIds).then(function () {
        savedRecord.assigned_to_members = memberIds;
        return savedRecord;
      });
    });
  }

  function legacySave(table, payload, id, conflictColumn) {
    return legacyRequireSession().then(function (session) {
      var path = "/rest/v1/" + table;
      var method = id ? "PATCH" : "POST";
      if (id) {
        path += "?id=eq." + encodeURIComponent(id);
      } else if (conflictColumn) {
        path += "?on_conflict=" + encodeURIComponent(conflictColumn);
      }
      var prefer = "return=representation";
      if (conflictColumn) { prefer = "resolution=merge-duplicates," + prefer; }
      return legacyRequest(path, method, payload, session, { Prefer: prefer }).then(function (rows) {
        if (!rows || !rows.length) { throw new Error("Supabase no devolvió el registro guardado."); }
        return rows[0];
      });
    });
  }

  function legacyUpdate(table, id, updates) {
    return legacyRequireSession().then(function (session) {
      return legacyRequest("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id),
        "PATCH", updates, session, { Prefer: "return=representation" }).then(function (rows) {
        if (!rows || !rows.length) { throw new Error("No se encontró el registro que querías actualizar."); }
        return rows[0];
      });
    });
  }

  function legacyDelete(table, id) {
    return legacyRequireSession().then(function (session) {
      return legacyRequest("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id),
        "DELETE", null, session);
    });
  }

  function createClient() {
    if (!configured()) {
      return Promise.resolve(null);
    }
    if (!window.supabase || !window.supabase.createClient) {
      legacyMode = true;
      client = { legacy: true };
      return Promise.resolve(client);
    }
    client = window.supabase.createClient(window.APP_CONFIG.supabaseUrl, window.APP_CONFIG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return Promise.resolve(client);
  }

  function getSession() {
    if (legacyMode) {
      return legacyValidSession().then(function (session) { return { session: session }; });
    }
    return requireClient().auth.getSession().then(function (result) {
      if (result.error) { throw result.error; }
      return result.data;
    });
  }

  function signIn(email, password) {
    if (legacyMode) {
      return legacyRequest("/auth/v1/token?grant_type=password", "POST", {
        email: email,
        password: password
      }, null).then(function (session) {
        legacySaveSession(session);
        if (legacyAuthCallback) { legacyAuthCallback("SIGNED_IN", session); }
        return { session: session, user: session.user };
      });
    }
    return requireClient().auth.signInWithPassword({ email: email, password: password }).then(function (result) {
      if (result.error) { throw result.error; }
      return result.data;
    });
  }

  function signOut() {
    if (legacyMode) {
      return legacyValidSession().then(function (session) {
        if (!session) { legacyClearSession(); return; }
        return legacyRequest("/auth/v1/logout", "POST", {}, session).then(function () {
          legacyClearSession();
          if (legacyAuthCallback) { legacyAuthCallback("SIGNED_OUT", null); }
        });
      });
    }
    return requireClient().auth.signOut().then(function (result) {
      if (result.error) { throw result.error; }
    });
  }

  function onAuthChange(callback) {
    if (legacyMode) {
      legacyAuthCallback = callback;
      return { data: { subscription: { unsubscribe: function () {} } } };
    }
    return requireClient().auth.onAuthStateChange(function (_event, session) { callback(session); });
  }

  function readAll() {
    if (legacyMode) { return legacyReadAll(); }
    var activeClient = requireClient();
    return Promise.all([
      activeClient.from("family_members").select("*").order("created_at", { ascending: true }),
      activeClient.from("calendar_events").select("*").order("event_date", { ascending: true }),
      activeClient.from("family_tasks").select("*").order("due_date", { ascending: true }),
      activeClient.from("daily_menus").select("*").order("menu_date", { ascending: true }),
      activeClient.from("calendar_event_assignees").select("event_id, member_id"),
      activeClient.from("family_task_assignees").select("task_id, member_id"),
      listPhotos()
    ]).then(function (results) {
      return {
        members: ensure(results[0]),
        events: attachAssignees(ensure(results[1]), ensure(results[4]), "event_id"),
        tasks: attachAssignees(ensure(results[2]), ensure(results[5]), "task_id"),
        menus: ensure(results[3]),
        photos: results[6]
      };
    });
  }

  function localDateKey(date) {
    var month = String(date.getMonth() + 1);
    var day = String(date.getDate());
    return date.getFullYear() + "-" + (month.length < 2 ? "0" : "") + month +
      "-" + (day.length < 2 ? "0" : "") + day;
  }

  function ensureRecurringTasks() {
    var readRules;
    if (legacyMode) {
      readRules = legacyRequireSession().then(function (session) {
        return legacyRequest(legacyTablePath("family_recurring_task_rules",
          "select=id,title,weekday,member_id&is_active=eq.true"), "GET", null, session);
      });
    } else {
      readRules = requireClient().from("family_recurring_task_rules")
        .select("id, title, weekday, member_id")
        .eq("is_active", true)
        .then(ensure);
    }

    return readRules.then(function (rules) {
      var firstDay = new Date();
      firstDay.setHours(0, 0, 0, 0);
      var occurrences = [];
      for (var offset = 0; offset < 14; offset += 1) {
        var dueDate = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + offset);
        var date = localDateKey(dueDate);
        rules.forEach(function (rule) {
          if (dueDate.getDay() === Number(rule.weekday)) {
            occurrences.push({
              title: rule.title,
              due_date: date,
              assigned_to: rule.member_id,
              recurring_rule_id: rule.id,
              recurrence_date: date,
              completed: false
            });
          }
        });
      }
      if (!occurrences.length) { return 0; }

      var saveOccurrences;
      if (legacyMode) {
        saveOccurrences = legacyRequireSession().then(function (session) {
          return legacyRequest(
            "/rest/v1/family_tasks?on_conflict=recurring_rule_id%2Crecurrence_date",
            "POST",
            occurrences,
            session,
            { Prefer: "resolution=ignore-duplicates,return=representation" }
          );
        });
      } else {
        saveOccurrences = requireClient().from("family_tasks")
          .upsert(occurrences, {
            onConflict: "recurring_rule_id,recurrence_date",
            ignoreDuplicates: true
          })
          .select()
          .then(ensure);
      }

      return saveOccurrences.then(function (createdTasks) {
        if (!createdTasks || !createdTasks.length) { return 0; }
        var assignees = createdTasks.map(function (task) {
          return { task_id: task.id, member_id: task.assigned_to };
        });
        if (legacyMode) {
          return legacyRequireSession().then(function (session) {
            return legacyRequest("/rest/v1/family_task_assignees", "POST", assignees, session)
              .then(function () { return createdTasks.length; });
          });
        }
        return requireClient().from("family_task_assignees").insert(assignees)
          .then(ensure)
          .then(function () { return createdTasks.length; });
      });
    });
  }

  function saveEvent(event, id) {
    return saveAssignedRecord("calendar_events", "calendar_event_assignees", "event_id", event, id, false);
  }

  function saveMember(member, id) {
    if (legacyMode) { return legacySave("family_members", member, id); }
    var activeClient = requireClient();
    var query = id ? activeClient.from("family_members").update(member).eq("id", id) :
      activeClient.from("family_members").insert(member);
    return query.select().single().then(ensure);
  }

  function deleteMember(id) {
    if (legacyMode) { return legacyDelete("family_members", id); }
    return requireClient().from("family_members").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function deleteEvent(id) {
    if (legacyMode) { return legacyDelete("calendar_events", id); }
    return requireClient().from("calendar_events").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function saveTask(task, id) {
    return saveAssignedRecord("family_tasks", "family_task_assignees", "task_id", task, id, true);
  }

  function updateTask(id, updates) {
    if (legacyMode) { return legacyUpdate("family_tasks", id, updates); }
    return requireClient().from("family_tasks").update(updates).eq("id", id).select().single().then(ensure);
  }

  function deleteTask(id) {
    if (legacyMode) { return legacyDelete("family_tasks", id); }
    return requireClient().from("family_tasks").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function saveMenu(menu, id) {
    if (legacyMode) { return legacySave("daily_menus", menu, id, "menu_date"); }
    var activeClient = requireClient();
    var query = id ? activeClient.from("daily_menus").update(menu).eq("id", id) :
      activeClient.from("daily_menus").upsert(menu, { onConflict: "menu_date" });
    return query.select().single().then(ensure);
  }

  function deleteMenu(id) {
    if (legacyMode) { return legacyDelete("daily_menus", id); }
    return requireClient().from("daily_menus").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function notifyFamilyChange(notification) {
    if (legacyMode) {
      return legacyRequireSession().then(function (session) {
        return legacyRequest("/functions/v1/family-change-notification", "POST", notification, session);
      });
    }
    return requireClient().functions.invoke("family-change-notification", {
      body: notification
    }).then(function (result) {
      if (result.error) {
        var error = result.error;
        if (error.context && typeof error.context.json === "function") {
          return error.context.json().then(function (body) {
            throw new Error(body && body.error ? body.error : error.message);
          });
        }
        throw error;
      }
      return result.data;
    });
  }

  function listPhotos() {
    if (legacyMode) {
      return legacyRequireSession().then(function (session) { return legacyReadPhotos(session); });
    }
    var activeClient = requireClient();
    return activeClient.storage.from(window.APP_CONFIG.photoBucket).list("", {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" }
    }).then(function (result) {
      if (result.error) { throw result.error; }
      return Promise.all(result.data.filter(function (file) {
        return file.name && file.name.charAt(0) !== ".";
      }).map(function (file) {
        return activeClient.storage.from(window.APP_CONFIG.photoBucket).createSignedUrl(file.name, 3600).then(function (signed) {
          if (signed.error) { throw signed.error; }
          return { name: file.name, url: signed.data.signedUrl, created_at: file.created_at };
        });
      }));
    });
  }

  function uploadPhoto(file) {
    if (legacyMode) {
      var legacySafeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      var legacyPath = Date.now() + "-" + legacySafeName;
      var legacyObjectPath = legacyPath.split("/").map(encodeURIComponent).join("/");
      return legacyRequireSession().then(function (session) {
        return legacyRequest("/storage/v1/object/" + encodeURIComponent(window.APP_CONFIG.photoBucket) +
          "/" + legacyObjectPath, "POST", file, session, {
            "cache-control": "3600",
            "content-type": file.type || "application/octet-stream",
            "x-upsert": "false"
          }, true);
      });
    }
    var safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    var path = Date.now() + "-" + safeName;
    return requireClient().storage.from(window.APP_CONFIG.photoBucket).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type
    }).then(function (result) {
      if (result.error) { throw result.error; }
      return result.data;
    });
  }

  function deletePhoto(name) {
    if (legacyMode) {
      return legacyRequireSession().then(function (session) {
        return legacyRequest("/storage/v1/object/" + encodeURIComponent(window.APP_CONFIG.photoBucket),
          "DELETE", { prefixes: [name] }, session);
      });
    }
    return requireClient().storage.from(window.APP_CONFIG.photoBucket).remove([name]).then(function (result) {
      if (result.error) { throw result.error; }
    });
  }

  function subscribe(callback) {
    if (legacyMode) { return null; }
    return requireClient().channel("panel-familiar-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_tasks" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_event_assignees" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_task_assignees" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_menus" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_members" }, callback)
      .subscribe();
  }

  function removeSubscription(channel) {
    if (channel && client && !legacyMode) { client.removeChannel(channel); }
  }

  window.FamilyData = {
    createClient: createClient,
    isConfigured: function () { return !!client; },
    getSession: getSession,
    signIn: signIn,
    signOut: signOut,
    onAuthChange: onAuthChange,
    readAll: readAll,
    ensureRecurringTasks: ensureRecurringTasks,
    saveMember: saveMember,
    deleteMember: deleteMember,
    saveEvent: saveEvent,
    deleteEvent: deleteEvent,
    saveTask: saveTask,
    updateTask: updateTask,
    deleteTask: deleteTask,
    saveMenu: saveMenu,
    deleteMenu: deleteMenu,
    notifyFamilyChange: notifyFamilyChange,
    listPhotos: listPhotos,
    uploadPhoto: uploadPhoto,
    deletePhoto: deletePhoto,
    subscribe: subscribe,
    removeSubscription: removeSubscription
  };
}());
