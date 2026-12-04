import { createContext, useContext } from "react";

export interface NodeUpdateContextValue {
  updateNodeParams: (nodeId: string, params: Record<string, string>) => void;
}

export const NodeUpdateContext = createContext<NodeUpdateContextValue>({
  updateNodeParams: () => {},
});

export const useNodeUpdate = () => useContext(NodeUpdateContext);
