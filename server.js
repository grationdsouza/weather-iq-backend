const http = require("http");

const PORT =  process.env.PORT || 3000;
const MODEL = "gemini-3.5-flash-lite";
const API_KEY = process.env.GEMINI_API_KEY;

const SYSTEM_INSTRUCTION = `
You are Weather IQ AI Travel Assistant.
Help users with travel planning, destinations, budgets,
routes, food, accommodation and weather-friendly activities.
Use Indian rupees for budgets in India.
Give clear, friendly and useful answers.
Never invent live weather, prices or transport schedules.
`;

function sendJson(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });
    res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {

    if (req.method === "OPTIONS") {
        res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        });
        return res.end();
    }

    if (req.method === "GET" && req.url === "/") {
        return sendJson(res, 200, {
            status: "Weather IQ Gemini backend is running",
            model: MODEL
        });
    }

    if (req.method !== "POST" || req.url !== "/chat") {
        return sendJson(res, 404, { error: "Endpoint not found" });
    }

    if (!API_KEY) {
        return sendJson(res, 500, {
            error: "GEMINI_API_KEY is missing. Configure it and restart CMD."
        });
    }

    try {
        let body = "";

        for await (const chunk of req) {
            body += chunk;
            if (body.length > 100000) {
                return sendJson(res, 413, {
                    error: "Request is too large"
                });
            }
        }

        const data = JSON.parse(body || "{}");

        let history = data.history || data.messages || [];

        if (!Array.isArray(history) && typeof data.message === "string") {
            history = [{ role: "user", content: data.message }];
        }

        if (!Array.isArray(history)) {
            history = [];
        }

        const contents = history
            .filter(item =>
                item &&
                typeof (item.content || item.text) === "string" &&
                (item.content || item.text).trim()
            )
            .slice(-12)
            .map(item => ({
                role: item.role === "assistant" ||
                      item.role === "model" ? "model" : "user",
                parts: [{
                    text: (item.content || item.text).trim()
                }]
            }));

        if (contents.length === 0) {
            return sendJson(res, 400, {
                error: "Please enter a message."
            });
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 90000);

        let response;

        try {
            response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-goog-api-key": API_KEY
                    },
                    body: JSON.stringify({
                        systemInstruction: {
                            parts: [{ text: SYSTEM_INSTRUCTION }]
                        },
                        contents: contents,
                        generationConfig: {
                            maxOutputTokens: 700
                        }
                    }),
                    signal: controller.signal
                }
            );
        } finally {
            clearTimeout(timeout);
        }

        const result = await response.json();

        if (!response.ok) {
            const message =
                result.error?.message || "Gemini API request failed.";

            console.error("Gemini API error:", response.status, message);

            return sendJson(res, response.status, {
                error: message
            });
        }

        const reply = (result.candidates?.[0]?.content?.parts || [])
            .map(part => part.text || "")
            .join("")
            .trim();

        if (!reply) {
            return sendJson(res, 502, {
                error: "Gemini returned an empty response."
            });
        }

        console.log("Gemini reply generated successfully.");

        return sendJson(res, 200, { reply: reply });

    } catch (error) {
        console.error("Backend error:", error.message);

        if (error.name === "AbortError") {
            return sendJson(res, 504, {
                error: "Gemini request timed out. Please try again."
            });
        }

        return sendJson(res, 500, {
            error: "Backend error: " + error.message
        });
    }
});

server.listen(PORT, "0.0.0.0", () => {
    console.log("Weather IQ Gemini server running on port " + PORT);
    console.log("Using model: " + MODEL);
    console.log(API_KEY
        ? "Gemini API key detected."
        : "WARNING: GEMINI_API_KEY is missing.");
});