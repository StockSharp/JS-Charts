import { registerBuiltInLineDrawings } from './built-in-line-drawings.js';
import { registerBuiltInShapeDrawings } from './built-in-shape-drawings.js';
import { registerBuiltInAnalysisDrawings } from './built-in-analysis-drawings.js';
import { registerBuiltInPositionDrawings } from './built-in-position-drawings.js';
import { registerBuiltInTechnicalDrawings } from './built-in-technical-drawings.js';
import { registerBuiltInStrokeDrawings } from './built-in-stroke-drawings.js';
import { drawingDefinitionRegistry } from './drawing-registry.js';

registerBuiltInLineDrawings(drawingDefinitionRegistry);
registerBuiltInShapeDrawings(drawingDefinitionRegistry);
registerBuiltInAnalysisDrawings(drawingDefinitionRegistry);
registerBuiltInPositionDrawings(drawingDefinitionRegistry);
registerBuiltInTechnicalDrawings(drawingDefinitionRegistry);
registerBuiltInStrokeDrawings(drawingDefinitionRegistry);

export * from './drawing-model.js';
export * from './drawing-registry.js';
export * from './drawing-controller.js';
export * from './drawing-magnet.js';
export * from './interactive-drawing-primitive.js';
export * from './built-in-line-drawings.js';
export * from './built-in-shape-drawings.js';
export * from './built-in-analysis-drawings.js';
export * from './built-in-position-drawings.js';
export * from './built-in-technical-drawings.js';
export * from './built-in-stroke-drawings.js';
