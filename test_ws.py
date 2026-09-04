import asyncio
import websockets

async def test():
    try:
        async with websockets.connect("ws://localhost/ws") as websocket:
            print("Connected to WebSocket via Nginx!")
            await websocket.close()
    except Exception as e:
        print(f"Failed: {e}")

asyncio.run(test())
