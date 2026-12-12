# SALOM — Knowledge Without Limits

SALOM is an advanced, private local Artificial Intelligence platform designed to run on your personal computer using **Ollama**, a local **SQLite** database (`data/salom.db`), and a **Retrieval-Augmented Generation (RAG)** knowledge architecture.

SALOM never sends your prompts, documents, or chat history to cloud AI APIs.

---

## Key Capabilities

- **100% Local AI Engine**: Connects directly to your local Ollama server (`http://localhost:11434`) with live connection monitoring, streaming responses, adjustable temperature/context/max-tokens, and in-app model pulling.
- **Local RAG Knowledge Base**: Import **PDF, DOCX, TXT, and Markdown** documents across 20 curated knowledge categories. Documents are extracted, chunked, indexed into SQLite (`node:sqlite`), and queried using hybrid vector + BM25 retrieval (with Ollama `nomic-embed-text` embeddings when installed, or deterministic local feature vectors).
- **Clear Source Grounding**: Assistant responses distinguish between facts retrieved from your local documents (with expandable source excerpts and relevance scores) and general model knowledge.
- **8 Specialized AI Modes**: Standard Chat, Deep Thinking, Learning Mode, Research Mode, Writing Assistant, Translation, Coding Assistant, and Document Intelligence.
- **Bilingual & Dual-Theme UI**: Full **English (LTR)** and **Arabic (RTL)** support, plus **Dark Mode** and **Light Mode**.
- **Persistent Memory & History**: Local conversation search, edit & resend, regenerate, stop generation, Markdown/JSON export, and configurable local user memories.

---

## 1. Install Dependencies

Ensure **Node.js 22+** is installed, then install npm packages:

```bash
npm install
```

---

## 2. Install Ollama

Download and install Ollama for your operating system:

- **macOS / Windows**: Download from [https://ollama.com/download](https://ollama.com/download)
- **Linux**:
  ```bash
  curl -fsSL https://ollama.com/install.sh | sh
  ```

Start the local Ollama service:

```bash
ollama serve
```

---

## 3. Download Local AI Models

Choose models suited to your computer's RAM:

| Hardware | Recommended Model | Pull Command |
| --- | --- | --- |
| 4 GB RAM | Llama 3.2 1B (Lightweight) | `ollama pull llama3.2:1b` |
| 8 GB RAM | Llama 3.2 3B (Balanced) | `ollama pull llama3.2:3b` |
| 16 GB RAM | Qwen 2.5 7B (Strong Arabic & English) | `ollama pull qwen2.5:7b` |
| 16 GB RAM | DeepSeek R1 8B (Deep Thinking) | `ollama pull deepseek-r1:8b` |
| 16 GB RAM | Qwen 2.5 Coder 7B (Programming) | `ollama pull qwen2.5-coder:7b` |
| Optional RAG | Nomic Embed Text (274 MB Embeddings) | `ollama pull nomic-embed-text` |

You can also pull or delete models directly inside SALOM under **AI Models**.

---

## 4. Start SALOM (Backend + Frontend)

SALOM runs a unified Express + Vite server on port `3000`:

```bash
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

Open `http://localhost:3000` in your browser.

---

## 5. Importing Knowledge Documents

1. Open **Knowledge Base** in the sidebar.
2. Choose one of the 20 knowledge categories (e.g., Physics, Programming, History, Artificial Intelligence).
3. Drag and drop **PDF, DOCX, TXT, or Markdown** files (up to 25 MB per file).
4. Use **Research Mode**, **Document Intelligence**, or toggle **Local Knowledge: On** in any chat to retrieve relevant chunks and cite local sources.

---

## 6. Using SALOM Completely Offline

Once Ollama, your chosen local models, and npm dependencies are installed on your computer:
1. Disconnect from the internet.
2. Start `ollama serve` (if not already running as a background service).
3. Start `npm run dev` (or `npm start`).
4. All inference, document indexing, vector search, and conversation persistence operate 100% locally in `./data/salom.db`.

---

## Running Unit Tests

```bash
npx --yes tsx --test server/rag.test.ts server/db.test.ts
```
