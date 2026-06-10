/**
 * Batch Read Extension - 并发读取多个文件
 *
 * 提供 batch_read 工具，允许 Agent 一次性并发读取多个文件，
 * 以结构化的方式返回结果，提高多文件分析效率。
 *
 * 特性：
 * - 并发读取多个文件
 * - 结构化输出（路径、内容、状态、元数据）
 * - 单个文件失败不影响其他文件
 * - 自动截断处理（50KB / 2000 行限制）
 * - 支持 offset/limit 控制每个文件的读取范围
 *
 * 安装：
 *   pi install git:github.com/hwy/pi-batch-read
 * 使用：Agent 会自动调用 batch_read 工具
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateHead, DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFile, access } from "fs/promises";
import { constants } from "fs";
import { resolve } from "path";

// ─── Schema ──────────────────────────────────────────────────────────────────

const FileRequestSchema = Type.Object({
	path: Type.String({ description: "文件路径（相对或绝对）" }),
	offset: Type.Optional(Type.Number({ description: "开始读取的行号（1-indexed）" })),
	limit: Type.Optional(Type.Number({ description: "最大读取行数" })),
});

const BatchReadParamsSchema = Type.Object({
	files: Type.Array(FileRequestSchema, {
		description: "要读取的文件列表",
		minItems: 1,
		maxItems: 50,
	}),
});

// ─── Types ───────────────────────────────────────────────────────────────────

interface FileReadResult {
	path: string;
	content: string;
	lines: number;
	truncated: boolean;
	error?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * 读取单个文件并应用截断
 */
async function readSingleFile(
	cwd: string,
	request: { path: string; offset?: number; limit?: number }
): Promise<FileReadResult> {
	const absolutePath = resolve(cwd, request.path);

	try {
		// 检查文件可读性
		await access(absolutePath, constants.R_OK);

		// 读取文件内容
		const content = await readFile(absolutePath, "utf-8");
		const allLines = content.split("\n");

		// 应用 offset/limit
		const startLine = request.offset ? Math.max(0, request.offset - 1) : 0;
		const endLine = request.limit
			? startLine + request.limit
			: allLines.length;
		const selectedLines = allLines.slice(startLine, endLine);

		// 拼接内容
		let text = selectedLines.join("\n");
		let truncated = false;

		// 应用截断（50KB / 2000 行）
		const truncation = truncateHead(text, {
			maxLines: DEFAULT_MAX_LINES,
			maxBytes: DEFAULT_MAX_BYTES,
		});

		if (truncation.truncated) {
			text = truncation.content;
			truncated = true;
		}

		return {
			path: request.path,
			content: text,
			lines: selectedLines.length,
			truncated,
		};
	} catch (err: any) {
		return {
			path: request.path,
			content: "",
			lines: 0,
			truncated: false,
			error: err?.message || String(err),
		};
	}
}

/**
 * 格式化结果为结构化文本
 */
function formatResults(results: FileReadResult[]): string {
	const parts: string[] = [];

	for (const result of results) {
		parts.push(`## ${result.path}`);

		if (result.error) {
			parts.push(`**错误**: ${result.error}`);
		} else {
			if (result.truncated) {
				parts.push(`*(内容已截断，原始 ${result.lines} 行)*`);
			}
			parts.push("```");
			parts.push(result.content);
			parts.push("```");
		}

		parts.push(""); // 空行分隔
	}

	return parts.join("\n");
}

// ─── Extension ─────────────────────────────────────────────────────────────────

export default function batchReadExtension(pi: ExtensionAPI) {
	pi.registerTool({
		name: "batch_read",
		label: "Batch Read",
		description:
			"并发读取多个文件的内容。一次性读取多个文件比逐个调用 read 工具更高效。" +
			"支持 offset/limit 控制每个文件的读取范围。" +
			"单个文件读取失败不会影响其他文件。",

		promptSnippet: "并发读取多个文件的内容",

		promptGuidelines: [
			"Use batch_read when you need to read 2 or more files at once.",
			"Use batch_read for analyzing related files (e.g., a component and its test).",
			"Use batch_read when exploring a codebase and need to read multiple files.",
			"Fall back to read for single files or when you need precise offset/limit control.",
		],

		parameters: BatchReadParamsSchema,

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const { files } = params;

			// 并发读取所有文件
			const results = await Promise.all(
				files.map((file) => readSingleFile(ctx.cwd, file))
			);

			// 统计信息
			const successCount = results.filter((r) => !r.error).length;
			const errorCount = results.length - successCount;
			const totalLines = results.reduce((sum, r) => sum + r.lines, 0);

			// 格式化输出
			const formattedContent = formatResults(results);

			// 构建摘要
			const summary = [
				`已读取 ${files.length} 个文件，成功 ${successCount} 个` +
				(errorCount > 0 ? `，失败 ${errorCount} 个` : ""),
				`总计约 ${totalLines} 行`,
				"---",
				"",
			].join("\n");

			return {
				content: [
					{
						type: "text",
						text: summary + formattedContent,
					},
				],
				details: {
					results: results.map((r) => ({
						path: r.path,
						lines: r.lines,
						truncated: r.truncated,
						success: !r.error,
						error: r.error,
					})),
					summary: {
						total: files.length,
						success: successCount,
						errors: errorCount,
						totalLines,
					},
				},
			};
		},
	});
}
