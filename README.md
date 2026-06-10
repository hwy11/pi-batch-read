# pi-batch-read

Pi 扩展，提供 `batch_read` 工具，让 Agent 可以并发读取多个文件，提高多文件分析效率。

## 安装

### 方式一：通过 Git 安装（推荐）

```bash
pi install git:github.com/hwy/pi-batch-read
```

### 方式二：本地安装

```bash
git clone https://github.com/hwy/pi-batch-read.git
cd pi-batch-read
pi install .
```

## 使用

安装后 Agent 会自动在需要时使用 `batch_read` 工具。你也可以主动提示：

```
请用 batch_read 读取 src/components/ 下的所有文件
```

## 特性

- **并发读取**：同时读取多个文件，不阻塞等待
- **结构化输出**：每个文件以路径为标题，代码块包裹内容
- **错误隔离**：单个文件失败不影响其他文件
- **自动截断**：遵循 Pi 的 50KB/2000 行限制
- **offset/limit**：支持对每个文件单独控制读取范围

## 与内置 read 工具的对比

| 场景 | 推荐工具 |
|------|---------|
| 读取单个文件 | `read` |
| 读取 2+ 个文件 | **`batch_read`** ✅ |
| 需要精确 offset/limit | `read` |
| 探索代码库/批量分析 | **`batch_read`** ✅ |

## License

MIT
