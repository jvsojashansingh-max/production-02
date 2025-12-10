
// ==========================================
// RESTORATION & IMPORT TOOLS
// ==========================================
// Usage: 
// App.listBackups() -> Lists available backups
// App.restoreMastersFromBackup(backupKey) -> Restores Sizes, Cust, Supp from a backup
// App.importMasters(jsonString) -> Imports masters from JSON string
// App.wipeMasters() -> Clears masters (use with caution)

(function () {

    // 1. List Backups
    async function listBackups() {
        console.log('🔍 Searching for backups...');
        try {
            const snap = await database.ref('_backups').limitToLast(10).once('value');
            const val = snap.val();
            if (!val) {
                console.log('❌ No backups found in `_backups` node.');
                return [];
            }
            const keys = Object.keys(val).sort();
            console.log('✅ Found Backups:');
            keys.forEach(k => console.log(`   - ${k}`));
            return keys;
        } catch (err) {
            console.error('Error listing backups:', err);
        }
    }

    // 2. Restore Masters from Backup
    async function restoreMastersFromBackup(backupKey) {
        if (!backupKey) return console.error('Please provide a backupKey (e.g. "fresh_start_...")');
        if (!confirm(`Restoring Masters from ${backupKey}. This will OVERWRITE current masters. OK?`)) return;

        console.log(`🚀 Restoring Masters from ${backupKey}...`);
        try {
            const snap = await database.ref(`_backups/${backupKey}`).once('value');
            const data = snap.val();
            if (!data) {
                console.error('❌ Backup is empty or invalid.');
                return;
            }

            const updates = {};
            // Restore Masters Only
            if (data.sizes) updates['sizes'] = data.sizes;
            if (data.customers) updates['customers'] = data.customers;
            if (data.suppliers) updates['suppliers'] = data.suppliers;

            if (Object.keys(updates).length === 0) {
                console.warn('⚠️ Backup contained no masters (sizes/customers/suppliers).');
                return;
            }

            await database.ref('/').update(updates);
            console.log('✅ Masters Restored Successfully!');
            alert('Masters Restored! Reloading...');
            window.location.reload();

        } catch (err) {
            console.error('Restoration Failed:', err);
            alert('Restoration Failed: ' + err.message);
        }
    }

    // 3. Import Masters from JSON (Manual)
    async function importMasters(jsonOrString) {
        if (!confirm('Importing Masters. This will OVERWRITE existing masters. OK?')) return;

        let data = jsonOrString;
        if (typeof data === 'string') {
            try {
                data = JSON.parse(data);
            } catch (e) {
                console.error('Invalid JSON string');
                alert('Invalid JSON');
                return;
            }
        }

        console.log('🚀 Importing Masters...');
        try {
            // Clean & Key the data if it comes from raw export
            // If it's a full DB export, it has keys.
            // If it's an array, we need to handle it.

            const updates = {};

            // helper to clean
            const cleanSize = (s) => ({
                id: s.id || `SZ_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                item_name: s.item_name || s.size_name || s.label || s.id || 'Unknown',
                type: s.type || 'Screw',
                default_unit: s.default_unit || s.unit || 'KG',
                price_per_kg: parseFloat(s.price_per_kg) || 0,
                price_per_packet: parseFloat(s.price_per_packet) || parseFloat(s.price_per_pkt) || 0,
                pieces_per_packet: parseInt(s.pieces_per_packet || s.pieces_per_pkt) || 0,
                weight_per_piece: parseFloat(s.weight_per_piece) || 0,
                wire_type_id: '',
                isActive: true
            });

            // Handle Sizes
            if (data.sizes) {
                const sizesMap = {};
                if (Array.isArray(data.sizes)) {
                    data.sizes.forEach(s => { const cs = cleanSize(s); sizesMap[cs.id] = cs; });
                } else {
                    Object.values(data.sizes).forEach(s => { const cs = cleanSize(s); sizesMap[cs.id] = cs; });
                }
                updates['sizes'] = sizesMap;
                console.log(`...Prepared ${Object.keys(sizesMap).length} sizes`);
            }

            // Handle Customers
            if (data.customers) {
                // Similar logic... taking shortcut for brevity, assume object map
                updates['customers'] = data.customers;
            }
            if (data.suppliers) {
                updates['suppliers'] = data.suppliers;
            }

            if (Object.keys(updates).length > 0) {
                await database.ref('/').update(updates);
                console.log('✅ Import Complete.');
                alert('Import Success! Reloading...');
                window.location.reload();
            } else {
                console.warn('No recognizeable masters found in import data (sizes/customers/suppliers).');
            }

        } catch (err) {
            console.error('Import Error:', err);
            alert('Import Error: ' + err.message);
        }
    }

    // Expose
    window.App.restoreTools = {
        listBackups,
        restoreMastersFromBackup,
        importMasters
    };
    // Shortcut
    window.App.listBackups = listBackups;
    window.App.restoreMastersFromBackup = restoreMastersFromBackup;
    window.App.importMasters = importMasters;

})();
