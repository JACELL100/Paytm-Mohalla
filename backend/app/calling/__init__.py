"""Call worker: places queued calls through the OpenLine SIM gateway and runs the phone conversation.

Run on the venue laptop next to the gateway:  python -m app.calling   (see calling/README.md)

- worker.py   claims queued `calls` rows, dials through OpenLine, tracks the call, writes the heartbeat
- agent.py    WebSocket server the gateway connects to when the call is answered (audio in/out)
- brain.py    what the agent says: LLM with tools (Groq -> OpenRouter) and a rule-based fallback
- audio.py    VAD endpointing, Whisper STT, edge-tts TTS, sentence splitting
- gateway.py  small OpenLine REST client
- fake_caller.py  plays the gateway's role for testing without a phone
"""
