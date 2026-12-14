(function () {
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

  window.AppUtils = { dateKey: dateKey, emptyMessage: emptyMessage };
  window.APP_CONFIG = {
    supabaseUrl: "https://mzvukyvesrxjgsspctih.supabase.co",
    supabaseAnonKey: "sb_publishable_-l88QZ-K9n-36w9kyNr03w_XXnerhsF",
    weather: {
      latitude: 40.4168,
      longitude: -3.7038,
      place: "Madrid"
    },
    photoBucket: "family-photos"
  };
}());
