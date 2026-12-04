import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as path from 'path';
import * as fs from 'fs';
import { spawn } from 'child_process';

const ASSETS_DIR = path.join(process.cwd(), 'data', 'assets');

// 确保 assets 目录存在
if (!fs.existsSync(ASSETS_DIR)) {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
}

export class TTSENode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "tts",
    label: "TTS 配音",
    category: "Audio",
    inputs: [
      { id: "text", name: "文本输入", type: DataType.TEXT },
      { id: "voice", name: "音色选择", type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: "audio", name: "音频输出", type: DataType.AUDIO },
      { id: "subtitle", name: "字幕输出", type: DataType.JSON, optional: true },
      { id: "text", name: "原始文本", type: DataType.TEXT },
    ],
    params: [
      { key: "voice", label: "音色", type: "select", options: [
        { label: "小雨", value: "zh-CN-XiaoxiaoNeural" },
        { label: "云扬", value: "zh-CN-YunyangNeural" },
        { label: "English Female", value: "en-US-JennyNeural" },
        { label: "English Male", value: "en-US-GuyNeural" },
      ], default: "zh-CN-XiaoxiaoNeural" },
      { key: "rate", label: "语速", type: "select", options: [
        { label: "0.8x 慢速", value: "-20%" },
        { label: "1.0x 正常", value: "0%" },
        { label: "1.2x 快速", value: "+20%" },
      ], default: "0%" },
    ],
    icon: "",
    description: "文字转语音，生成音频文件",
  };

  constructor(instanceId: string) {
    super(instanceId, "tts", TTSENode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const textInput = ctx.inputs.get("text");
    const voiceInput = ctx.inputs.get("voice");
    
    if (!textInput || textInput.value === "" || textInput.value === null) {
      throw new Error("TTS 节点需要文本输入");
    }

    const text = String(textInput.value).trim();
    const voice = String(voiceInput?.value ?? ctx.params.voice ?? "zh-CN-XiaoxiaoNeural");
    const rate = String(ctx.params.rate ?? "0%");

    console.log(`[TTSENode] 开始生成 TTS: voice=${voice}, rate=${rate}`);

    // 生成音频文件路径
    const timestamp = Date.now();
    const outputPath = path.join(ASSETS_DIR, `tts_${timestamp}.mp3`);
    
    // 创建 Python 脚本调用 edge-tts
    const scriptContent = `
import asyncio
import edge_tts
import sys

async def main():
    text = sys.argv[1]
    voice = sys.argv[2]
    rate = sys.argv[3]
    output = sys.argv[4]
    
    communicate = edge_tts.Communicate(text, voice, rate=rate)
    await communicate.save(output)
    print(f"TTS saved to: {output}")

asyncio.run(main())
`;

    // 写入临时脚本
    const scriptPath = path.join(ASSETS_DIR, `tts_script_${timestamp}.py`);
    fs.writeFileSync(scriptPath, scriptContent, 'utf8');

    try {
      // 执行 Python 脚本
      await new Promise<void>((resolve, reject) => {
        const proc = spawn('python', [scriptPath, text, voice, rate, outputPath], {
          timeout: 60000,
          stdio: ['ignore', 'pipe', 'pipe']
        });

        let stderr = '';
        proc.stderr.on('data', (data) => {
          stderr += data.toString();
        });

        proc.on('close', (code) => {
          if (code === 0 && fs.existsSync(outputPath)) {
            resolve();
          } else {
            reject(new Error(`TTS failed with code ${code}: ${stderr}`));
          }
        });

        proc.on('error', (err) => {
          reject(err);
        });
      });

      const stats = fs.statSync(outputPath);
      console.log(`[TTSENode] TTS 完成: ${outputPath} (${stats.size} bytes)`);

      const results = new Map<string, NodeResult>();
      results.set("audio", {
        portId: "audio",
        type: DataType.AUDIO,
        value: outputPath,
        metadata: { voice, rate, size: stats.size },
      });
      results.set("text", {
        portId: "text",
        type: DataType.TEXT,
        value: text,
      });

      return results;
    } finally {
      // 清理临时脚本
      if (fs.existsSync(scriptPath)) {
        fs.unlinkSync(scriptPath);
      }
    }
  }
}
