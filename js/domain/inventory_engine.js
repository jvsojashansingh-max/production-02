/**
 * INVENTORY ENGINE (Domain Logic)
 * Pure functions for calculating stock movements and rebuilding state.
 * No side effects. No database calls.
 */

(function () {
    const InventoryEngine = {};

    /**
     * Standard Inventory Item Structure
     * @typedef {Object} StockItem
     * @property {string} size_id
     * @property {number} raw_wire_qty (KG)
     * @property {number} finished_goods_qty (PKT)
     * @property {Object} stages - { "FURNACE": 100, "PLATING": 50 }
     */

    function createEmptyStock(sizeId) {
        return {
            size_id: sizeId,
            raw_wire_qty: 0,
            finished_goods_qty: 0,
            stages: {}
        };
    }

    /**
     * Calculate delta for a Sales Invoice
     * Sales reduce Finished Goods (PKT)
     */
    InventoryEngine.applySales = function (currentStock, lines, isReversal = false) {
        const stock = currentStock ? JSON.parse(JSON.stringify(currentStock)) : createEmptyStock('');
        const multiplier = isReversal ? 1 : -1;

        lines.forEach(line => {
            // Only affect stock if line has a valid size
            if (!line.sizeId) return;
            if (stock.size_id && stock.size_id !== line.sizeId) return; // Mismatched stock object

            const qty = Number(line.qty || line.quantity) || 0;

            // Sales are usually in PKT (packets) or KG (if raw wire sale?)
            // Assuming Sales = Finished Goods reduction
            const unit = line.unit || line.unit_type || 'PKT'; // Default to PKT if undefined? Or safer to require it?

            if (unit === 'PKT') {
                stock.finished_goods_qty = (stock.finished_goods_qty || 0) + (qty * multiplier);
            } else if (unit === 'KG') {
                // Rare: selling raw wire? Or Selling loose screws by KG?
                // If selling raw wire:
                stock.raw_wire_qty = (stock.raw_wire_qty || 0) + (qty * multiplier);
            }
        });

        // Prevent -0
        if (stock.finished_goods_qty === -0) stock.finished_goods_qty = 0;
        if (stock.raw_wire_qty === -0) stock.raw_wire_qty = 0;

        return stock;
    };

    /**
     * Calculate delta for a Purchase Invoice
     * Purchase increases Raw Wire (KG) or Ready Goods (PKT)
     */
    InventoryEngine.applyPurchase = function (currentStock, lines, isReversal = false) {
        const stock = currentStock ? JSON.parse(JSON.stringify(currentStock)) : createEmptyStock('');
        const multiplier = isReversal ? -1 : 1;

        lines.forEach(line => {
            if (!line.sizeId && !line.wireSizeId) return;
            // Note: Purchase might be for Wire (Raw) or Ready Screws (Finished or Stage)

            const qty = Number(line.qty || line.quantity) || 0;
            const category = (line.category || '').toLowerCase(); // 'wire' or 'ready screws' or others

            if (category.includes('wire') || line.unit === 'KG') {
                stock.raw_wire_qty = (stock.raw_wire_qty || 0) + (qty * multiplier);
            } else if (category.includes('ready') || line.unit === 'PKT') {
                // If specific stage is defined (e.g. buying semi-finished), add to Stage Inventory
                if (line.stage && line.stage !== 'Finished Goods') {
                    if (!stock.stages) stock.stages = {};
                    const stageKey = line.stage;
                    // Legacy used 'bags' for stage inventory. 
                    const bags = Number(line.bags_received || line.receivedBags) || Math.max(1, Math.ceil(qty));
                    stock.stages[stageKey] = (stock.stages[stageKey] || 0) + (bags * multiplier);
                } else {
                    // Default to Finished Goods (PKT)
                    stock.finished_goods_qty = (stock.finished_goods_qty || 0) + (qty * multiplier);
                }
            }
        });

        return stock;
    };

    /**
     * Calculate delta for Production (Bag Produced)
     * Production MOVES stock from Raw Wire -> First Stage (Header)??
     * OR simply ADDS to Stage Inventory (and Raw Wire is consumed separately?)
     * 
     * Convention: 
     * Production Entry = Bags produced at a specific machine/stage.
     * This usually implies consumption of previous stage or raw material?
     * For now, typically "Production" adds to Stage Inventory (WIP).
     * Consumption is often implicit or verified via "Wire Issue".
     * 
     * Let's assume: Production ADDS to the specific Stage Inventory.
     */
    InventoryEngine.applyProduction = function (currentStock, entry, isReversal = false) {
        const stock = currentStock ? JSON.parse(JSON.stringify(currentStock)) : createEmptyStock(entry.sizeId);
        const multiplier = isReversal ? -1 : 1;

        const stage = entry.stage || 'HEADER';
        const qty = Number(entry.bags || 0); // Bags are just count? Or Weight?
        // Usually stage inventory is tracked in BAGS or KG?
        // If entry has 'weight', use that. If 'bags', keep bag count.
        // Let's assume we track WIP in BAGS for now, or normalize to KG if weight provided.

        if (!stock.stages) stock.stages = {};

        // Let's track simply "Quantity" in stage (could be bags or kg depending on convention)
        // Taking simplistic approach: Production increases WIP at that stage.
        const currentStageQty = stock.stages[stage] || 0;
        stock.stages[stage] = currentStageQty + (qty * multiplier);

        return stock;
    };

    /**
     * Packing Entry
     * Moves stock from Stage (WIP) -> Finished Goods (PKT)
     */
    InventoryEngine.applyPacking = function (currentStock, entry, isReversal = false) {
        const stock = currentStock ? JSON.parse(JSON.stringify(currentStock)) : createEmptyStock(entry.sizeId);
        const multiplier = isReversal ? -1 : 1;

        // 1. Consume from Source Stage
        const sourceStage = entry.stage || 'TAMPERING';
        const bagsUsed = Number(entry.bagsUsed || 0);

        if (!stock.stages) stock.stages = {};
        const currentStageQty = stock.stages[sourceStage] || 0;
        stock.stages[sourceStage] = currentStageQty - (bagsUsed * multiplier);

        // 2. Add to Finished Goods
        const packetsMade = Number(entry.packetsProduced || entry.packets || 0);
        stock.finished_goods_qty = (stock.finished_goods_qty || 0) + (packetsMade * multiplier);

        return stock;
    };

    // Production Flow Configuration
    InventoryEngine.STAGE_ORDER = {
        'Wire Input': { prev: null, next: 'Header' },
        'Header': { prev: 'Wire Input', next: 'Rolling' },
        'Rolling': { prev: 'Header', next: 'Furnace' },
        'Furnace': { prev: 'Rolling', next: 'Tampering' },
        'Tampering': { prev: 'Furnace', next: 'Plating' },
        'Plating': { prev: 'Tampering', next: 'Finished Goods' },
        'Packing': { prev: 'Plating', next: 'Finished Goods' },
        'Production': { prev: 'Rolling', next: 'Finished Goods' },
        'Finished Goods': { prev: 'Plating', next: null }
    };

    // Expose Global
    window.InventoryEngine = InventoryEngine;

})();
