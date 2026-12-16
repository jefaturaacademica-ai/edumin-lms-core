"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { calculateEduminCredits, derivePaymentStateForCredits, sumarCreditosDesdePagos } from "@/lib/utils/credits";
import { parseDiplomadosFromProfile } from "@/lib/utils/profileParser";

export type MatriculaResult = {
  success: boolean;
  message: string;
  webhookDelivered?: boolean;
};

const MAX_UPDATE_ATTEMPTS = 3;

export async function matricularCurso(
  cursoId: string,
  nombreCurso: string,
): Promise<MatriculaResult> {
  if (!cursoId || !nombreCurso) {
    return { success: false, message: "El curso seleccionado no es válido." };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Tu sesión ha expirado. Ingresa nuevamente." };
    }

    const admin = createAdminClient();
    let enrolledStudent:
      | {
          numero_documento: string;
          nombres: string;
          cuotas_pagadas: number;
          paquete_adquirido?: string;
          cupos_creditos?: any;
        }
      | null = null;

    // Cada reintento vuelve a calcular los créditos con el estado más reciente
    // para evitar consumir más cupos de los liberados en solicitudes paralelas.
    for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
      const [{ data: profile, error: profileError }, { data: pagosData }] = await Promise.all([
        admin
          .from("profiles")
          .select("id, roles, numero_documento, nombres, cuotas_pagadas, diplomados, cursos")
          .eq("id", user.id)
          .maybeSingle(),
        admin
          .from("pagos")
          .select("id, paquete_id, creditos, paquete_snapshot, detalle_financiero, monto, estado, created_at")
          .eq("profile_id", user.id),
      ]);

      if (profileError || !profile) {
        return { success: false, message: "No fue posible obtener tu perfil." };
      }

      const esEstudiante = (profile.roles as any)?.academico === "ESTUDIANTE";
      if (!esEstudiante) {
        return { success: false, message: "Sólo los estudiantes pueden realizar matrículas." };
      }

      const dipsActuales = parseDiplomadosFromProfile(profile);
      const creditosPagos = sumarCreditosDesdePagos(pagosData || []);
      const paymentState = derivePaymentStateForCredits({ pagos: pagosData || [], profile });
      const eduminCredits = calculateEduminCredits({
        paqueteAdquirido: creditosPagos.paquetePrincipalId || "COMPLETO",
        cuotasPagadas: paymentState.cuotasPagadas,
        cuotasTotales: paymentState.cuotasTotales,
        tipoPago: paymentState.tipoPago,
        diplomadosConsumidos: dipsActuales.length,
        diplomadosRenovables: creditosPagos.diplomadosRenovables,
        creditosDiplomadosBase: creditosPagos.creditosDiplomadosTotal,
        creditosCursosBase: creditosPagos.creditosCursosTotal,
      });

      if (eduminCredits.diplomados.disponibles <= 0) {
        return {
          success: false,
          message: "No tienes créditos disponibles. Registra una nueva cuota para continuar.",
        };
      }

      enrolledStudent = profile;
      break;
    }

    if (!enrolledStudent) {
      return {
        success: false,
        message: "No pudimos confirmar tu matrícula. Inténtalo nuevamente.",
      };
    }

    const webhookUrl = process.env.NEXT_PUBLIC_N8N_Q10_WEBHOOK_URL;
    let webhookDelivered = false;

    if (webhookUrl) {
      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            evento: "curso_matriculado",
            alumno: {
              nombre: enrolledStudent.nombres,
              numero_documento: enrolledStudent.numero_documento,
              paquete: enrolledStudent.paquete_adquirido,
              cuotas_pagadas: enrolledStudent.cuotas_pagadas,
              cupos_creditos: enrolledStudent.cupos_creditos,
            },
            curso: { id: cursoId, nombre: nombreCurso },
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });
        webhookDelivered = webhookResponse.ok;
      } catch (webhookError) {
        console.error("No fue posible notificar la matrícula a n8n.", webhookError);
      }
    }

    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Tu matrícula en ${nombreCurso} fue registrada correctamente.`,
      webhookDelivered,
    };
  } catch (error) {
    console.error("Error al matricular al estudiante.", error);
    return {
      success: false,
      message: "Ocurrió un error inesperado al procesar tu matrícula.",
    };
  }
}
