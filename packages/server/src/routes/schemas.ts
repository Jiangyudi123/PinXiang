import { Type, Static } from '@sinclair/typebox';

// ========== Workflow Schema ==========
export const WorkflowSchema = Type.Object({
  id: Type.Optional(Type.String()),
  name: Type.String({ minLength: 1, maxLength: 100 }),
  description: Type.Optional(Type.String({ maxLength: 500 })),
  nodes: Type.Array(Type.Object({
    id: Type.String(),
    type: Type.String(),
    position: Type.Object({ x: Type.Number(), y: Type.Number() }),
    data: Type.Any(),
  })),
  edges: Type.Optional(Type.Array(Type.Object({
    id: Type.String(),
    source: Type.String(),
    target: Type.String(),
    sourceHandle: Type.Optional(Type.String()),
    targetHandle: Type.Optional(Type.String()),
  }))),
  version: Type.Optional(Type.String()),
  metadata: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type WorkflowInput = Static<typeof WorkflowSchema>;

// ========== Execution Schema ==========
export const ExecuteWorkflowSchema = Type.Object({
  workflowId: Type.String({ minLength: 1 }),
  params: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type ExecuteWorkflowInput = Static<typeof ExecuteWorkflowSchema>;

// ========== Task Schema ==========
export const CreateTaskSchema = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 200 }),
  description: Type.Optional(Type.String({ maxLength: 1000 })),
  workflowId: Type.Optional(Type.String()),
  priority: Type.Optional(Type.Union([
    Type.Literal('low'),
    Type.Literal('medium'),
    Type.Literal('high'),
  ])),
});

export type CreateTaskInput = Static<typeof CreateTaskSchema>;

// ========== Asset Schema ==========
export const UploadAssetSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 200 }),
  type: Type.Union([
    Type.Literal('image'),
    Type.Literal('video'),
    Type.Literal('audio'),
    Type.Literal('document'),
  ]),
  tags: Type.Optional(Type.Array(Type.String())),
});

export type UploadAssetInput = Static<typeof UploadAssetSchema>;

// ========== Provider Config Schema ==========
export const ProviderConfigSchema = Type.Object({
  name: Type.Optional(Type.String({ maxLength: 100 })),
  apiKey: Type.Optional(Type.String({ minLength: 1 })),
  apiUrl: Type.Optional(Type.String({ format: 'uri' })),
  extraConfig: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type ProviderConfigInput = Static<typeof ProviderConfigSchema>;
