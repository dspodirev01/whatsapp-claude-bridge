// Сервер-мост между WhatsApp Business Cloud API и Google Gemini API
//
// Как это работает:
// 1. Клиент пишет сообщение на ваш бизнес-номер WhatsApp
// 2. Meta присылает это сообщение на наш webhook (POST /webhook)
// 3. Мы отправляем текст сообщения в Gemini API
// 4. Ответ Gemini отправляем обратно клиенту через WhatsApp Cloud API

const express = require("express");
const app = express();
app.use(express.json());

// ==== Настройки (берутся из переменных окружения — их надо задать при деплое) ====
const {
      VERIFY_TOKEN,          // Придумайте любую строку сами, например "villa2026" — она же вводится в настройках Webhook в Meta
      WHATSAPP_TOKEN,        // Постоянный Access Token из Meta for Developers (Шаг 1 в панели WhatsApp)
      PHONE_NUMBER_ID,       // Phone Number ID из той же панели
      GEMINI_API_KEY,        // Ваш API-ключ Google Gemini (aistudio.google.com -> Get API Key)
      PORT = 3000,
} = process.env;

// ==== 1. Верификация Webhook (Meta делает GET-запрос один раз при подключении) ====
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

// ==== 2. Приём входящих сообщений от WhatsApp ====
app.post("/webhook", async (req, res) => {
      // Meta требует быстрый ответ 200 — обрабатываем сообщение асинхронно
           res.sendStatus(200);

           try {
                   const entry = req.body.entry?.[0];
                   const change = entry?.changes?.[0];
                   const message = change?.value?.messages?.[0];

        if (!message) return; // это может быть статус доставки, а не новое сообщение

        const from = message.from; // номер клиента
        const text = message.text?.body;

        if (!text) return; // пока обрабатываем только текстовые сообщения

        console.log(`Сообщение от ${from}: ${text}`);

        const geminiReply = await askGemini(text);
                   await sendWhatsAppMessage(from, geminiReply);
           } catch (err) {
                   console.error("Ошибка обработки сообщения:", err);
           }
});

// ==== Функция: спросить у Gemini ====
async function askGemini(userText) {
      const model = "gemini-2.5-flash"; // бесплатный, быстрый; можно заменить на gemini-2.5-flash-lite при нехватке лимита
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

  const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
                    contents: [{ parts: [{ text: userText }] }],
          }),
  });

  const data = await response.json();

  if (data.error) {
          console.error("Ошибка Gemini API:", data.error);
          return "Извините, не получилось сформировать ответ.";
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      return text || "Извините, не получилось сформировать ответ.";
}

// ==== Функция: отправить сообщение обратно в WhatsApp ====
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

// ==== Проверка, что сервер жив ====
app.get("/", (req, res) => {
      res.send("WhatsApp <-> Claude bridge server работает.");
});

app.listen(PORT, () => {
      console.log(`Сервер запущен на порту ${PORT}`);
});
