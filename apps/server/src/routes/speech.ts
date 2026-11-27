import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../app";
import { HttpError, parse, sendError } from "../lib/http";

const LANGS = ["hi-IN", "en-IN", "mai-IN"] as const;

/** Optional server-side speech. Without SARVAM_API_KEY both answer 501 "key not set". */
export async function speechRoutes(app: FastifyInstance, deps: AppDeps) {
  app.addContentTypeParser(
    /^audio\//,
    { parseAs: "buffer", bodyLimit: 5 * 1024 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.post("/api/stt", async (req, reply) => {
    try {
      if (!deps.stt) throw new HttpError(501, "key_not_set", "SARVAM_API_KEY is not set");
      const lang = parse(z.object({ lang: z.enum(LANGS).default("hi-IN") }), req.query).lang;
      const audio = req.body;
      if (!Buffer.isBuffer(audio) || audio.length < 100) throw new HttpError(400, "no_audio");
      const out = await deps.stt.transcribe(
        audio,
        req.headers["content-type"] ?? "audio/webm",
        lang,
      );
      return out;
    } catch (err) {
      if (err instanceof HttpError) return sendError(reply, err);
      return sendError(reply, new HttpError(502, "stt_failed", "Speech service did not answer"));
    }
  });

  app.post("/api/tts", async (req, reply) => {
    try {
      if (!deps.tts) throw new HttpError(501, "key_not_set", "SARVAM_API_KEY is not set");
      const body = parse(
        z.object({
          text: z.string().min(1).max(2500),
          lang: z.enum(["hi-IN", "en-IN"]).default("hi-IN"),
        }),
        req.body,
      );
      const out = await deps.tts.synthesize(body.text, body.lang);
      return reply.header("content-type", out.mimeType).send(out.audio);
    } catch (err) {
      if (err instanceof HttpError) return sendError(reply, err);
      return sendError(reply, new HttpError(502, "tts_failed", "Speech service did not answer"));
    }
  });
}
