# Voice and calls

Talk to your bots instead of typing, have them read replies aloud, or call them.

## Set up a voice provider

Your server may supply a default voice connection. To use your own, open **Settings → Voice**,
pick a **Provider** and add its **API key**:

- **OpenAI** speaks and transcribes.
- **Self-hosted** uses your own OpenAI-compatible speech server, such as Kokoro or Whisper. Enter its
  **Server URL**. If another server transcribes, enter it as **Transcription server URL**, with its own
  **Transcription API key** if it needs one. **Speech model** and **Transcription model** pick the
  server's models.

Then choose a **Voice**, and use **Hear a sample** to check it.

Voice settings apply to every [space](./spaces.md). A space can customize them in its settings.

## Talk instead of typing

Hold the microphone in the composer and speak; release to send. Slide up to lock recording so you
don't have to keep holding.

## Hear replies

- To hear one reply, choose **Read aloud** on the message.
- To hear every reply from a bot, ask it in chat to read its replies aloud, and to use a voice if
  you want one other than your default. Once read-aloud is on, the bot's **Settings** show **Read
  replies aloud** and its **Voice**, where you can change or turn them off.

## Call a bot

Choose **Call** at the top of the chat. During a call you can **Mute**, open the **Transcript**,
minimize the call and keep using the app, or **Hang up**. The transcript stays in the chat
afterwards.

To switch languages during a call, turn on **Detect call language automatically** in
**Settings → Voice**. This setting applies to new calls on this device. It uses the configured
transcription provider instead of the device or browser recognizer and asks before sharing audio.
Supported languages and any charges depend on the provider.

Bots can call you too: ask "call me at 5 to go over the day", or a bot may call when you've missed
the same reminder several times. You'll see that the bot is calling you; answer or **Decline**. A
missed call shows **Call back** in the chat.

## Join a meeting

Open **Meetings** in a bot chat to send the bot to Zoom, Google Meet, or a Microsoft Teams work meeting and get a speaker-labeled transcript. See [Meetings](./meetings.md) to join a call, find the transcript, and ask about it.
