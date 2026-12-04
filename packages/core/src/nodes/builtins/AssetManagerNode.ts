import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * AssetManagerNode — 素材管理节点
 * 统一管理角色图、场景图、风格图
 */
export class AssetManagerNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'asset_manager',
    label: '素材管理',
    category: 'Input',
    inputs: [
      { id: 'search', name: '搜索关键词', type: DataType.TEXT, optional: true },
      { id: 'category', name: '分类', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'assets', name: '素材列表', type: DataType.JSON },
      { id: 'selected', name: '选中素材', type: DataType.JSON, optional: true },
    ],
    params: [
      { key: 'action', label: '操作', type: 'select', default: 'list', options: [
        { label: '列出素材', value: 'list' },
        { label: '上传素材', value: 'upload' },
        { label: '删除素材', value: 'delete' },
      ]},
      { key: 'assetCategory', label: '素材分类', type: 'select', default: 'character', options: [
        { label: '角色', value: 'character' },
        { label: '场景', value: 'scene' },
        { label: '风格', value: 'style' },
        { label: '音效', value: 'sfx' },
      ]},
    ],
    icon: '',
    description: '统一管理所有媒体素材库',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'asset_manager', AssetManagerNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const action = String(this.params.action ?? 'list');
    const category = String(this.params.assetCategory ?? 'character');
    const search = ctx.inputs.get('search') ? String(ctx.inputs.get('search')!.value) : '';

    // 从资产目录扫描素材
    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    const categoryDir = path.join(assetsDir, category);
    
    let assets: Array<{ id: string; name: string; path: string; type: string }> = [];
    
    if (fs.existsSync(categoryDir)) {
      const entries = fs.readdirSync(categoryDir);
      assets = entries.map(name => ({
        id: name.replace(/\.[^/.]+$/, ''),
        name,
        path: path.join(categoryDir, name),
        type: path.extname(name).slice(1) || 'file',
      }));
    } else {
      // 也扫描 assets 根目录
      if (fs.existsSync(assetsDir)) {
        const entries = fs.readdirSync(assetsDir);
        assets = entries.filter(e => !e.startsWith('.')).map(name => ({
          id: name.replace(/\.[^/.]+$/, ''),
          name,
          path: path.join(assetsDir, name),
          type: path.extname(name).slice(1) || 'file',
        }));
      }
    }

    // 过滤搜索
    if (search) {
      assets = assets.filter(a => a.name.toLowerCase().includes(search.toLowerCase()));
    }

    const nr = new Map<string, NodeResult>();
    nr.set('assets', { portId: 'assets', type: DataType.JSON, value: { assets, category, count: assets.length } });
    return nr;
  }
}
