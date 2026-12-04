/**
 * useGroups - 节点分组管理 Hook
 * 
 * 支持创建、管理、折叠/展开节点分组
 */

import { useState, useCallback, useRef } from 'react';
import type { Node, Edge } from 'reactflow';

export interface NodeGroup {
  id: string;
  label: string;
  nodeIds: string[];
  position: { x: number; y: number };
  size: { width: number; height: number };
  collapsed: boolean;
  color: string;
}

export interface UseGroupsReturn {
  /** 所有分组 */
  groups: NodeGroup[];
  /** 当前选中的分组ID */
  selectedGroupId: string | null;
  /** 创建分组 */
  createGroup: (nodeIds: string[], nodes: Node[]) => NodeGroup;
  /** 删除分组 */
  deleteGroup: (groupId: string) => void;
  /** 更新分组 */
  updateGroup: (groupId: string, updates: Partial<NodeGroup>) => void;
  /** 折叠/展开分组 */
  toggleGroup: (groupId: string) => void;
  /** 选中分组 */
  selectGroup: (groupId: string | null) => void;
  /** 获取节点所属分组 */
  getGroupForNode: (nodeId: string) => NodeGroup | null;
  /** 获取分组内的节点 */
  getGroupNodes: (groupId: string) => Node[];
  /** 按分组组织节点 */
  organizeByGroups: (nodes: Node[]) => { nodes: Node[], groups: NodeGroup[] };
}

const GROUP_COLORS = [
  '#BB86FC', // 紫色
  '#03DAC6', // 青色
  '#CF6679', // 粉色
  '#4CAF50', // 绿色
  '#FF9800', // 橙色
  '#2196F3', // 蓝色
];

let groupIdCounter = 1;

function generateGroupId(): string {
  return `group-${Date.now()}-${groupIdCounter++}`;
}

export function useGroups(): UseGroupsReturn {
  const [groups, setGroups] = useState<NodeGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  /**
   * 创建分组
   */
  const createGroup = useCallback((nodeIds: string[], allNodes: Node[]): NodeGroup => {
    if (nodeIds.length === 0) return null as any;
    
    // 计算包围盒
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodeIds.forEach(id => {
      const node = allNodes.find(n => n.id === id);
      if (node) {
        minX = Math.min(minX, node.position.x);
        minY = Math.min(minY, node.position.y);
        maxX = Math.max(maxX, node.position.x + (node.width || 150));
        maxY = Math.max(maxY, node.position.y + (node.height || 40));
      }
    });
    
    const padding = 20;
    const newGroup: NodeGroup = {
      id: generateGroupId(),
      label: `分组 ${groups.length + 1}`,
      nodeIds,
      position: { x: minX - padding, y: minY - padding },
      size: { 
        width: (maxX - minX) + padding * 2, 
        height: (maxY - minY) + padding * 2 
      },
      collapsed: false,
      color: GROUP_COLORS[groups.length % GROUP_COLORS.length],
    };
    
    setGroups(prev => [...prev, newGroup]);
    setSelectedGroupId(newGroup.id);
    
    return newGroup;
  }, [groups]);

  /**
   * 删除分组
   */
  const deleteGroup = useCallback((groupId: string) => {
    setGroups(prev => prev.filter(g => g.id !== groupId));
    if (selectedGroupId === groupId) {
      setSelectedGroupId(null);
    }
  }, [selectedGroupId]);

  /**
   * 更新分组
   */
  const updateGroup = useCallback((groupId: string, updates: Partial<NodeGroup>) => {
    setGroups(prev => prev.map(g => 
      g.id === groupId ? { ...g, ...updates } : g
    ));
  }, []);

  /**
   * 折叠/展开分组
   */
  const toggleGroup = useCallback((groupId: string) => {
    setGroups(prev => prev.map(g => 
      g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
    ));
  }, []);

  /**
   * 选中分组
   */
  const selectGroup = useCallback((groupId: string | null) => {
    setSelectedGroupId(groupId);
  }, []);

  /**
   * 获取节点所属分组
   */
  const getGroupForNode = useCallback((nodeId: string): NodeGroup | null => {
    return groups.find(g => g.nodeIds.includes(nodeId)) || null;
  }, [groups]);

  /**
   * 获取分组内的节点
   */
  const getGroupNodes = useCallback((groupId: string): Node[] => {
    const group = groups.find(g => g.id === groupId);
    if (!group) return [];
    return []; // 需要传入所有节点
  }, [groups]);

  /**
   * 按分组组织节点
   */
  const organizeByGroups = useCallback((allNodes: Node[]) => {
    const groupedNodes = new Set<string>();
    const uncategorizedNodes: Node[] = [];
    
    groups.forEach(group => {
      group.nodeIds.forEach(nodeId => {
        groupedNodes.add(nodeId);
      });
    });
    
    allNodes.forEach(node => {
      if (!groupedNodes.has(node.id)) {
        uncategorizedNodes.push(node);
      }
    });
    
    return {
      nodes: allNodes,
      groups,
      uncategorizedNodes,
    };
  }, [groups]);

  return {
    groups,
    selectedGroupId,
    createGroup,
    deleteGroup,
    updateGroup,
    toggleGroup,
    selectGroup,
    getGroupForNode,
    getGroupNodes,
    organizeByGroups,
  };
}
