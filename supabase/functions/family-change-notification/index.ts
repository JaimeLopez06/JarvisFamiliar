import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ChangeType = "event" | "menu" | "task";
type ChangeAction = "created" | "updated" | "deleted" | "saved";

type NotificationInput = {
  type: ChangeType;
  action: ChangeAction;
  title?: string;
  date?: string;
  time?: string;
  assignedTo?: string[];
  lunch?: string;
  dinner?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value !== "string" || value.length > maxLength) {
    throw new Error(`El campo ${field} no es válido.`);
  }
  return value.trim();
}

function optionalTextList(value: unknown, field: string, maxLength: number): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 10) {
    throw new Error(`El campo ${field} tiene demasiados elementos.`);
  }
  const parsed = values.map((item) => optionalText(item, field, maxLength));
  if (parsed.some((item) => !item)) {
    throw new Error(`El campo ${field} no es válido.`);
  }
  return Array.from(new Set(parsed as string[]));
}

function parseNotification(value: unknown): NotificationInput {
  if (!isRecord(value)) {
    throw new Error("El aviso no tiene un formato válido.");
  }

  const type = value.type;
  const action = value.action;
  const allowedActions: Record<ChangeType, ChangeAction[]> = {
    event: ["created", "updated", "deleted"],
    menu: ["saved", "deleted"],
    task: ["created"],
  };
  if (type !== "event" && type !== "menu" && type !== "task") {
    throw new Error("El tipo de aviso no es válido.");
  }
  if (typeof action !== "string" || !allowedActions[type].includes(action as ChangeAction)) {
    throw new Error("La acción de aviso no está permitida.");
  }

  const date = optionalText(value.date, "date", 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("La fecha no es válida.");
  }
  const time = optionalText(value.time, "time", 5);
  if (time && !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error("La hora no es válida.");
  }

  return {
    type,
    action: action as ChangeAction,
    title: optionalText(value.title, "title", 160),
    date,
    time,
    assignedTo: optionalTextList(value.assignedTo, "assignedTo", 80),
    lunch: optionalText(value.lunch, "lunch", 160),
    dinner: optionalText(value.dinner, "dinner", 160),
  };
}

function notificationText(
  notification: NotificationInput,
  actorName: string,
  members: Array<{ id: string; name: string }>,
): { subject: string; text: string } {
  const subjectActions: Record<ChangeType, Record<ChangeAction, string>> = {
    event: {
      created: "ha añadido un evento",
      updated: "ha modificado un evento",
      deleted: "ha eliminado un evento",
      saved: "",
    },
    menu: {
      created: "",
      updated: "",
      deleted: "ha eliminado un menú",
      saved: "ha actualizado el menú",
    },
    task: {
      created: "ha añadido una tarea",
      updated: "",
      deleted: "",
      saved: "",
    },
  };
  const actionText = subjectActions[notification.type][notification.action];
  const subject = `Panel Familiar: ${actorName} ${actionText}`;
  const lines = [
    `Hola, familia: ${actorName} ${actionText}.`,
  ];

  if (notification.title) {
    lines.push(`${notification.type === "event" ? "Evento" : "Tarea"}: ${notification.title}`);
  }
  if (notification.date) {
    lines.push(`Fecha: ${notification.date}${notification.time ? ` a las ${notification.time}` : ""}`);
  }
  if (notification.type === "menu") {
    if (notification.lunch) { lines.push(`Comida: ${notification.lunch}`); }
    if (notification.dinner) { lines.push(`Cena: ${notification.dinner}`); }
  }
  if (notification.assignedTo && notification.assignedTo.length) {
    const assignedNames = members
      .filter((member) => notification.assignedTo?.includes(member.id))
      .map((member) => member.name);
    if (assignedNames.length) { lines.push(`Asignado a: ${assignedNames.join(", ")}`); }
  }
  lines.push("", "Panel Familiar");

  return { subject, text: lines.join("\n") };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405, headers: corsHeaders });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return Response.json({ error: "Inicia sesión para enviar avisos." }, { status: 401, headers: corsHeaders });
  }

  let notification: NotificationInput;
  try {
    notification = parseNotification(await request.json());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "El aviso no es válido." },
      { status: 400, headers: corsHeaders },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const emailJsServiceId = Deno.env.get("EMAILJS_SERVICE_ID");
  const emailJsTemplateId = Deno.env.get("EMAILJS_TEMPLATE_ID");
  const emailJsPublicKey = Deno.env.get("EMAILJS_PUBLIC_KEY");
  const emailJsPrivateKey = Deno.env.get("EMAILJS_PRIVATE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey ||
      !emailJsServiceId || !emailJsTemplateId || !emailJsPublicKey || !emailJsPrivateKey) {
    console.error("Faltan secretos requeridos para enviar avisos familiares.");
    return Response.json(
      { error: "El envío de correo no está configurado en Supabase." },
      { status: 503, headers: corsHeaders },
    );
  }

  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const accessToken = authorization.slice("Bearer ".length);
    const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
    if (userError || !userData.user) {
      return Response.json({ error: "La sesión no es válida." }, { status: 401, headers: corsHeaders });
    }

    const actorMemberId = userData.user.user_metadata?.family_member_id;
    if (typeof actorMemberId !== "string" || !actorMemberId) {
      return Response.json(
        { error: "La cuenta no está vinculada a un perfil familiar." },
        { status: 403, headers: corsHeaders },
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: membersData, error: membersError } = await adminClient
      .from("family_members")
      .select("id, name");
    if (membersError) { throw membersError; }
    const members = membersData || [];
    const actor = members.find((member) => member.id === actorMemberId);
    if (!actor) {
      return Response.json(
        { error: "El perfil de esta cuenta no existe en la familia." },
        { status: 403, headers: corsHeaders },
      );
    }

    const { data: usersData, error: usersError } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (usersError) { throw usersError; }
    const recipientEmails = Array.from(new Set((usersData.users || [])
      .filter((user) => user.id !== userData.user.id && user.email)
      .filter((user) => members.some((member) => member.id === user.user_metadata?.family_member_id))
      .map((user) => user.email as string)));

    if (recipientEmails.length === 0) {
      return Response.json({ sentTo: 0 }, { headers: corsHeaders });
    }

    const message = notificationText(notification, actor.name, members);
    for (let index = 0; index < recipientEmails.length; index += 1) {
      if (index > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }

      const emailResponse = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: emailJsServiceId,
          template_id: emailJsTemplateId,
          user_id: emailJsPublicKey,
          accessToken: emailJsPrivateKey,
          template_params: {
            to_email: recipientEmails[index],
            subject: message.subject,
            message: message.text,
          },
        }),
      });
      if (!emailResponse.ok) {
        const providerError = await emailResponse.text();
        console.error("EmailJS rechazó el aviso familiar.", emailResponse.status, providerError);
        return Response.json(
          { error: "El proveedor de correo no pudo enviar el aviso." },
          { status: 502, headers: corsHeaders },
        );
      }
    }

    return Response.json({ sentTo: recipientEmails.length }, { headers: corsHeaders });
  } catch (error) {
    console.error("Error al procesar el aviso familiar.", error);
    return Response.json(
      { error: "No se pudo procesar el aviso familiar." },
      { status: 500, headers: corsHeaders },
    );
  }
});
