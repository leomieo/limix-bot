# Host Shell for local models

In **Settings → Keys → Model servers → OpenAI-compatible**, turn on **Host Shell for local models**. In a direct chat with a local OpenAI-compatible model that supports tools, ask it to run a command on this computer. With **Ask**, Limix Bot shows the command and working directory before it runs. With **Full access**, it runs under the account running Limix Bot without a confirmation for each call.

The setting starts off. It applies to the owner's direct chats with local connections such as llama.cpp, Ollama and LM Studio. An explicitly selected Local VM, Cloud computer or disabled computer mode keeps its own scope. The per-bot tool selector can include or exclude `native:host_shell_exec`.

When Host Shell is available, the model receives instructions to use it first and to report failures without opening a visible shell. Limix Bot rejects direct Terminal launches through the host Computer Use tool before it contacts the computer driver. Other app launches keep their existing approval behavior.

On Windows the tool starts a hidden Windows PowerShell process. On Linux and macOS it uses `/bin/sh`. Commands start in the chat's host folder unless an absolute host directory is supplied. The result includes stdout, stderr and the process exit code. Each call has its own process and a timeout. **Stop** cancels an active call.

```sh
pnpm exec vitest run server/host-shell.e2e.test.ts
pnpm exec vitest run server/drivers/chat-mcp-tools.test.ts -t 'blocks opening a host Terminal'
pnpm exec vitest run src/components/keys/KeysPage.dom.test.ts -t 'Host Shell'
```

The server fixture uses an isolated Limix Bot data directory and a loopback fake provider. It runs real shell commands against disposable files and checks the default-off state, allowing and denying a command, Full access, exit codes, timeout, Stop, tool selection and a tools-disabled connection. The fixture retains its log and bounded command evidence in the temporary verification directory. The settings test drives the switch in the renderer with a mocked configuration API.
