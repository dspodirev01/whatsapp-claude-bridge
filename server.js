// Сервер-мост между WhatsApp Business Cloud API и Claude (Anthropic API)
//
// Как это работает:
// 1. Клиент пишет сообщение на ваш бизнес-номер WhatsApp
// 2. Meta присылает это сообщение на наш webhook (POST /webhook)
// 3. Мы отправляем текст сообщения в Claude API
// 4. Ответ Claude отправляем обратно клиенту через WhatsApp Cloud API

const express = require("express");
const app = express();
app.use(express.json());

const {
    VERIFY_TOKEN,
    WHATSAPP_TOKEN,
    PHONE_NUMBER_ID,
    ANTHROPIC_API_KEY,
    PORT = 3000,
} = process.env;

app.get("/webhook", (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

          if (mode === "subscribe" && token === VERIFY_TOKEN) {
                console.log("Webhook подтверждён Meta");
                res.status(200).send(challenge);
          } else {
                res.sendStatus(403);
          }
});

app.post("/webhook", async (req, res) => {
    res.sendStatus(200);

           try {
                 const entry = req.body.entry?.[0];
                 const change = entry?.changes?.[0];
                 const message = change?.value?.messages?.[0];

      if (!message) return;

      const from = message.from;
                 const text = message.text?.body;

      if (!text) return;

      console.log(`Сообщение от ${from}: ${text}`);

      const claudeReply = await askClaude(text);
                 await sendWhatsAppMessage(from, claudeReply);
           } catch (err) {
                 console.error("Ошибка обработки сообщения:", err);
           }
});

async function askClaude(userText) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
                  "Content-Type": "application/json",
                  "x-api-key": ANTHROPIC_API_KEY,
                  "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
                  model: "claude-sonnet-4-6",
                  max_tokens: 1024,
                  messages: [{ role: "user", content: userText }],
          }),
    });

  const data = await response.json();
    const textBlock = data.content?.find((c) => c.type === "text");
    return textBlock?.text || "Извините, не получилось сформировать ответ.";
}

async function sendWhatsAppMessage(to, text) {
    const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;

  await fetch(url, {
        method: "POST",
        headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        },
        body: JSON.stringify({
                messaging_product: "whatsapp",
                to,
                text: { body: text },
        }),
  });
}

app.get("/", (req, res) => {
    res.send("WhatsApp <-> Claude bridge server работает.");
});

app.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
