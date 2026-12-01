"""Python client: every method sends one wire literal."""
import os


class Client:
    def __init__(self):
        self.debug = os.getenv("NOTES_DEBUG")

    def add(self, title):
        return self._send("notes.add", {"title": title})

    def list(self):
        return self._send("notes.list", {})

    def search(self, q):
        return self._send("notes.search", {"q": q})

    def _send(self, method, params):
        return {"method": method, "params": params}
