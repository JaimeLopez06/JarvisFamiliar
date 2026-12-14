(function () {
  "use strict";

  var client = null;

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

  function createClient() {
    if (!configured()) {
      return Promise.resolve(null);
    }
    if (!window.supabase || !window.supabase.createClient) {
      return Promise.reject(new Error("No se pudo cargar el SDK de Supabase. Comprueba tu conexión a Internet."));
    }
    client = window.supabase.createClient(window.APP_CONFIG.supabaseUrl, window.APP_CONFIG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return Promise.resolve(client);
  }

  function getSession() {
    return requireClient().auth.getSession().then(function (result) {
      if (result.error) { throw result.error; }
      return result.data;
    });
  }

  function signIn(email, password) {
    return requireClient().auth.signInWithPassword({ email: email, password: password }).then(function (result) {
      if (result.error) { throw result.error; }
      return result.data;
    });
  }

  function signOut() {
    return requireClient().auth.signOut().then(function (result) {
      if (result.error) { throw result.error; }
    });
  }

  function onAuthChange(callback) {
    return requireClient().auth.onAuthStateChange(function (_event, session) { callback(session); });
  }

  function readAll() {
    var activeClient = requireClient();
    return Promise.all([
      activeClient.from("family_members").select("*").order("created_at", { ascending: true }),
      activeClient.from("calendar_events").select("*").order("event_date", { ascending: true }),
      activeClient.from("family_tasks").select("*").order("due_date", { ascending: true }),
      activeClient.from("daily_menus").select("*").order("menu_date", { ascending: true }),
      listPhotos()
    ]).then(function (results) {
      return {
        members: ensure(results[0]),
        events: ensure(results[1]),
        tasks: ensure(results[2]),
        menus: ensure(results[3]),
        photos: results[4]
      };
    });
  }

  function saveEvent(event, id) {
    var activeClient = requireClient();
    var query = id ? activeClient.from("calendar_events").update(event).eq("id", id) :
      activeClient.from("calendar_events").insert(event);
    return query.select().single().then(ensure);
  }

  function saveMember(member, id) {
    var activeClient = requireClient();
    var query = id ? activeClient.from("family_members").update(member).eq("id", id) :
      activeClient.from("family_members").insert(member);
    return query.select().single().then(ensure);
  }

  function deleteMember(id) {
    return requireClient().from("family_members").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function deleteEvent(id) {
    return requireClient().from("calendar_events").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function saveTask(task, id) {
    var activeClient = requireClient();
    var query = id ? activeClient.from("family_tasks").update(task).eq("id", id) :
      activeClient.from("family_tasks").insert(task);
    return query.select().single().then(ensure);
  }

  function updateTask(id, updates) {
    return requireClient().from("family_tasks").update(updates).eq("id", id).select().single().then(ensure);
  }

  function deleteTask(id) {
    return requireClient().from("family_tasks").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function saveMenu(menu, id) {
    var activeClient = requireClient();
    var query = id ? activeClient.from("daily_menus").update(menu).eq("id", id) :
      activeClient.from("daily_menus").upsert(menu, { onConflict: "menu_date" });
    return query.select().single().then(ensure);
  }

  function deleteMenu(id) {
    return requireClient().from("daily_menus").delete().eq("id", id).then(function (result) { ensure(result); });
  }

  function notifyFamilyChange(notification) {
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
    return requireClient().storage.from(window.APP_CONFIG.photoBucket).remove([name]).then(function (result) {
      if (result.error) { throw result.error; }
    });
  }

  function subscribe(callback) {
    return requireClient().channel("panel-familiar-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_tasks" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_menus" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_members" }, callback)
      .subscribe();
  }

  function removeSubscription(channel) {
    if (channel && client) { client.removeChannel(channel); }
  }

  window.FamilyData = {
    createClient: createClient,
    isConfigured: function () { return !!client; },
    getSession: getSession,
    signIn: signIn,
    signOut: signOut,
    onAuthChange: onAuthChange,
    readAll: readAll,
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
