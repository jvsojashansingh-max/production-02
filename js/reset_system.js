
// ==========================================
// SYSTEM RESET & CLEAN START SCRIPT
// ==========================================
// Usage: App.resetSystem() from console

// ==========================================
// SYSTEM RESET & CLEAN START SCRIPT
// ==========================================
// Usage: App.resetSystem() from console
(function () {

    async function resetSystem() {
        if (!confirm('⚠️ WARNING: NUCLEAR OPTION\n\nThis will DELETE ALL transactions.\nIt will REWRITE all Masters.\n\nAre you sure?')) return;

        // Explicit warning about Backup
        if (!confirm('⚠️ BACKUP WARNING: This script will NOT create a full backup because the data is too large.\n\nPlease ensure you have manually exported your data from the Firebase Console if you need it.\n\nClick OK to Proceed with WIPE, Cancel to abort.')) {
            console.log('Cancelled.');
            return;
        }

        console.log('🚀 Starting System Reset...');
        App.ui.showToast('Starting System Reset...', 'info');

        try {
            // 1. WIPE TRANSACTIONS (Sequential Removes)
            const wipePaths = [
                'salesInvoices',
                'purchaseInvoices',
                'quotes',
                'productionEntries',
                'packingEntries',
                'inventory',
                'stockLevels',
                'ledgerEntries',
                'activityLogs',
                'machineDailyTotals',
                'packingRemarks'
            ];

            console.log('...Wiping transaction tables (Sequentially)');
            for (const path of wipePaths) {
                console.log(`   - Wiping ${path}...`);
                await database.ref(path).remove();
            }

            // 2. READ MASTERS (Before wiping checks/updates)
            console.log('...Reading current Masters');
            const [sizesSnap, custSnap, suppSnap, machinesSnap] = await Promise.all([
                database.ref('sizes').once('value'),
                database.ref('customers').once('value'),
                database.ref('suppliers').once('value'),
                database.ref('machines').once('value')
            ]);

            const oldSizes = sizesSnap.val() || {};
            const oldCust = custSnap.val() || {};
            const oldSupp = suppSnap.val() || {};
            const oldMachines = machinesSnap.val() || {};

            // 3. RE-KEY MASTERS (Process and SET individually)

            // --- SIZES ---
            console.log('...Processing Sizes');
            const newSizes = {};
            let sizeCount = 0;
            Object.values(oldSizes).forEach(s => {
                if (!s) return;
                const safeId = `SZ_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
                newSizes[safeId] = {
                    id: safeId,
                    item_name: s.item_name || s.size_name || s.label || s.id,
                    type: s.type || 'Screw',
                    default_unit: s.default_unit || s.unit || 'KG',
                    price_per_kg: parseFloat(s.price_per_kg) || 0,
                    price_per_packet: parseFloat(s.price_per_packet) || parseFloat(s.price_per_pkt) || 0,
                    pieces_per_packet: parseInt(s.pieces_per_packet || s.pieces_per_pkt) || 0,
                    weight_per_piece: parseFloat(s.weight_per_piece) || 0,
                    wire_type_id: '',
                    isActive: true
                };
                sizeCount++;
            });
            // Write Sizes
            if (sizeCount > 0) {
                console.log(`...Saving ${sizeCount} re-keyed sizes`);
                await database.ref('sizes').set(newSizes);
            } else {
                // If no sizes, maybe ensure node is empty or default?
                await database.ref('sizes').set({});
            }


            // --- CUSTOMERS ---
            console.log('...Processing Customers');
            const newCust = {};
            let custCount = 0;
            Object.values(oldCust).forEach(c => {
                if (!c) return;
                const safeId = `CUST_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
                newCust[safeId] = {
                    id: safeId,
                    display_name: c.display_name || c.name || c.customer_name || 'Unknown',
                    phone: c.phone || '',
                    address: c.address || '',
                    gstNumber: c.gstNumber || '',
                    type: 'CUSTOMER',
                    isActive: true
                };
                custCount++;
            });
            await database.ref('customers').set(newCust);


            // --- SUPPLIERS ---
            console.log('...Processing Suppliers');
            const newSupp = {};
            let suppCount = 0;
            Object.values(oldSupp).forEach(s => {
                if (!s) return;
                const safeId = `SUPP_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
                newSupp[safeId] = {
                    id: safeId,
                    supplier_name: s.supplier_name || s.name || s.display_name || 'Unknown',
                    display_name: s.supplier_name || s.name || s.display_name || 'Unknown',
                    phone: s.phone || '',
                    address: s.address || '',
                    gstNumber: s.gstNumber || '',
                    type: 'SUPPLIER',
                    isActive: true
                };
                suppCount++;
            });
            await database.ref('suppliers').set(newSupp);

            // 4. CLEAN MACHINES
            console.log('...Cleaning Machine Metadata');
            const machineUpdates = {};
            let hasMachineUpdates = false;
            Object.keys(oldMachines).forEach(mId => {
                machineUpdates[`${mId}/current_size`] = null;
                machineUpdates[`${mId}/dailyProduction`] = 0;
                machineUpdates[`${mId}/clickerCount`] = 0;
                hasMachineUpdates = true;
            });
            if (hasMachineUpdates) {
                await database.ref('machines').update(machineUpdates);
            }

            console.log('✅ SYSTEM RESET COMPLETE.');
            alert('System Reset Success! Page will reload.');
            window.location.reload();

        } catch (err) {
            console.error('❌ RESET FAILED', err);
            alert('Reset Failed: ' + err.message);
        }
    }

    window.App.resetSystem = resetSystem;

})();
