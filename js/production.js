/**
 * PRODUCTION TAB LOGIC
 * Handles production entry, machine groups, and recording production.
 */

(function () {
    // Expose functions globally as they are called by inline HTML event handlers
    window.renderProductionEntryTab = renderProductionEntryTab;
    window.toggleProductionGroup = toggleProductionGroup;
    window.setProductionFilter = setProductionFilter;
    window.recordProduction = recordProduction;
    window.addOneBag = addOneBag;
    window.resetClicker = resetClicker;

    // Local state for production filter
    let productionFilter = localStorage.getItem('productionFilter') || 'All';

    // Render Production Entry Tab with Grouped Machines
    function renderProductionEntryTab() {
        const container = document.getElementById('production-entry-grid');
        if (!container) return;
        container.innerHTML = '';
        container.className = ''; // Remove grid class

        // Safe init
        if (!App.state.machines) App.state.machines = [];
        if (!App.state.machineDailyTotals) App.state.machineDailyTotals = {};

        const machineGroups = [
            { name: 'Header Machines', type: 'Header' },
            { name: 'Rolling Machines', type: 'Rolling' },
            { name: 'Hardening Furnace', type: 'Furnace' },
            { name: 'Tampering Machine', type: 'Tampering' },
            { name: 'Plating Machines', type: 'Plating' }
        ];

        const roleAllowedTypes = getCurrentRoleMachineTypes(); // null => no restriction
        let renderedAnyGroup = false;

        machineGroups.forEach(group => {
            // Existing UI filter
            if (productionFilter !== 'All' && group.type !== productionFilter) return;

            // New: role-based filter
            if (roleAllowedTypes && !roleAllowedTypes.includes(group.type)) return;

            const groupMachines = App.state.machines.filter(m => {
                return (m.machine_type || m.type) === group.type;
            });
            if (groupMachines.length === 0) return;

            renderedAnyGroup = true;

            const sectionDiv = document.createElement('div');
            sectionDiv.className = 'machine-group-section';
            sectionDiv.style = 'margin-bottom: var(--space-24);';

            sectionDiv.innerHTML = `
                <div class="machine-group-header" style="display: flex; align-items: center; gap: var(--space-12); margin-bottom: var(--space-16); cursor: pointer;" onclick="toggleProductionGroup('${group.type}')">
                    <span class="group-toggle-icon" id="prod-toggle-${group.type}" style="font-size: var(--font-size-lg); transition: transform var(--duration-normal);">▼</span>
                    <h3 style="margin: 0; color: var(--color-primary);">${group.name} (${groupMachines.length})</h3>
                </div>
                <div class="machine-group-content" id="prod-content-${group.type}" style="display: block;">
                    <div class="machine-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: var(--space-16);">
                        ${groupMachines.map(machine => `
                            <div class="machine-card">
                                <div class="machine-header">
                                    <span class="machine-name">${getMachineDisplayName(machine)}</span>
                                    <span class="status ${(machine.status || 'Idle').toLowerCase()}">${machine.status || 'Idle'}</span>
                                </div>
                                
                                <div style="margin-bottom: var(--space-12); font-size: var(--font-size-sm); color: var(--color-text-secondary);">
                                    Current Size: <strong id="current-size-${machine.id}">${App.utils.resolveSizeName(getMachineSizeId(machine))}</strong><br>
                                    Today's Total: <strong id="total-${machine.id}" style="color: var(--color-primary); font-size: var(--font-size-lg);">${machine.dailyProduction || 0} bags</strong>
                                </div>
                                
                                <div class="production-input">
                                    <div style="flex: 1;">
                                        <label class="form-label">Bags Since Last Reading:</label>
                                        <input type="number" class="form-control" id="${machine.id}-bags" 
                                               placeholder="Enter bag count" min="0">
                                    </div>
                                    <button class="prod-action-btn" onclick="recordProduction('${machine.id}')">Record</button>
                                    <button class="prod-action-btn secondary" onclick="resetClicker('${machine.id}')">Reset</button>
                                    <button class="prod-action-btn ghost" onclick="addOneBag('${machine.id}')">+1</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;

            container.appendChild(sectionDiv);
        });

        if (!renderedAnyGroup) {
            container.innerHTML = '<p style="color:#ccc;">No machines available for your role / filters.</p>';
        }
    }

    // Toggle production group visibility
    function toggleProductionGroup(groupType) {
        const content = document.getElementById(`prod-content-${groupType}`);
        const icon = document.getElementById(`prod-toggle-${groupType}`);
        if (!content || !icon) {
            console.warn('toggleProductionGroup: missing DOM nodes for', groupType);
            return;
        }

        if (content.style.display === 'none') {
            content.style.display = 'block';
            icon.textContent = '▼';
            icon.style.transform = 'rotate(0deg)';
        } else {
            content.style.display = 'none';
            icon.textContent = '▶';
            icon.style.transform = 'rotate(-90deg)';
        }
    }

    function setProductionFilter(type) {
        productionFilter = type;
        try { localStorage.setItem('productionFilter', type); } catch (e) { }
        const select = document.getElementById('productionFilterSelect');
        if (select) select.value = type;
        renderProductionEntryTab();
    }

    function recordProduction(machineId) {
        console.log(`Recording production for machine: ${machineId}`);

        const machine = App.state.machines.find(m => m.id === machineId);
        if (!machine) { alert(`⚠️ Machine ${machineId} not found`); return; }

        const bagsInput = document.getElementById(`${machineId}-bags`);
        if (!bagsInput) { alert('⚠️ Unable to find the bag input. Reload page.'); return; }

        const bags = parseInt(bagsInput.value);
        if (!bags || isNaN(bags) || bags <= 0) { alert('⚠️ Please enter a valid positive number of bags'); return; }

        const machineName = getMachineDisplayName(machine);
        const rawSizeId = getMachineSizeId(machine);
        const sizeId = rawSizeId;

        if (!sizeId) { alert(`⚠️ Please set a size for ${machineName} in Size Control first`); return; }
        const sizeLabel = App.utils.resolveSizeName(sizeId);

        const stage = getMachineStage(machine);
        const sizeKey = sizeId; // Use standard key for consistency
        const prevStage = InventoryEngine.STAGE_ORDER[stage]?.prev;

        // Validation: auto-deduct from previous stage
        let deductFromPrev = false;
        if (prevStage && prevStage !== 'Wire Input') {
            const prevInv = (App.state.inventory && App.state.inventory[prevStage]) || {};
            const available = prevInv[sizeKey] || 0;
            if (available < bags) {
                alert(`⚠️ Insufficient inventory in ${prevStage}\nRequired: ${bags} bags\nAvailable: ${available} bags`);
                return;
            }
            deductFromPrev = true;
        }

        // New Entry ID
        const entryId = `prod-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

        // Construct Atomic Payload
        const atomicUpdates = {};

        // 1. Production Entry
        atomicUpdates[`productionEntries/${entryId}`] = {
            id: entryId,
            machineId: machineId,
            machineName: machineName,
            size: sizeId,
            bags: bags,
            timestamp: new Date().toISOString(),
            stage: stage
        };

        // 2. Machine Stats (Atomic Increment)
        // Use ServerValue.increment so we don't overwrite with stale local data
        atomicUpdates[`machines/${machineId}/dailyProduction`] = firebase.database.ServerValue.increment(bags);
        atomicUpdates[`machines/${machineId}/clickerCount`] = firebase.database.ServerValue.increment(bags);

        // 3. Inventory Updates (Root Path - Atomic Increment)
        // Add to Current Stage
        atomicUpdates[`inventory/${stage}/${sizeKey}`] = firebase.database.ServerValue.increment(bags);

        // Deduct from Previous Stage
        if (deductFromPrev) {
            // Decrement by adding negative
            atomicUpdates[`inventory/${prevStage}/${sizeKey}`] = firebase.database.ServerValue.increment(-bags);
        }

        // Optimistic UI data
        const currentDailyTotal = (machine.dailyProduction || 0);

        // Execute Atomic Write
        database.ref().update(atomicUpdates)
            .then(() => {
                console.log('Production recorded atomically');
                // Optimistic UI Update provided by listeners usually, but for instant feedback:
                const totalEl = document.getElementById(`total-${machineId}`);
                if (totalEl) totalEl.textContent = `${currentDailyTotal + bags} bags`;
                bagsInput.value = '';

                // Alert / Toast
                const dedMsg = deductFromPrev ? ` (deducted from ${prevStage})` : '';
                App.ui.showToast(`Recorded ${bags} bags of ${sizeLabel} from ${machineName}${dedMsg}`, 'success');

                // Logs handled by listeners or fire-and-forget here
                recordActionLog('Production Entry', `${machineName} recorded ${bags} bags`, {
                    machineId, size: sizeLabel, bags, stage, prevStage: deductFromPrev ? prevStage : null
                });

            })
            .catch(err => {
                console.error('Atomic Production Save Failed', err);
                alert('Shown Toast: Failed to save production.');
            });
    }

    function addOneBag(machineId) {
        // Atomic logic for +1 bag
        const machine = App.state.machines.find(m => m.id === machineId);
        if (!machine) return;

        const bags = 1;
        const machineName = getMachineDisplayName(machine);
        const rawSizeId = getMachineSizeId(machine);
        const sizeId = rawSizeId;
        if (!sizeId) { alert(`Set size for ${machineName} first`); return; }

        const stage = getMachineStage(machine);
        const sizeKey = sizeId;
        const prevStage = InventoryEngine.STAGE_ORDER[stage]?.prev;

        let deductFromPrev = false;
        if (prevStage && prevStage !== 'Wire Input') {
            const prevInv = (App.state.inventory && App.state.inventory[prevStage]) || {};
            const available = prevInv[sizeKey] || 0;
            // For +1, we might skip strict check or keep it. Keeping strict check is safer.
            if (available < bags) {
                alert(`Insufficient inventory in ${prevStage} for +1 bag.`);
                return;
            }
            deductFromPrev = true;
        }

        const entryId = `prod-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        const atomicUpdates = {};

        // 1. Log Entry
        atomicUpdates[`productionEntries/${entryId}`] = {
            id: entryId, machineId, machineName, size: sizeId, bags, timestamp: new Date().toISOString(), stage
        };

        // 2. Machine Stats (Atomic Increment)
        atomicUpdates[`machines/${machineId}/dailyProduction`] = firebase.database.ServerValue.increment(bags);
        atomicUpdates[`machines/${machineId}/clickerCount`] = firebase.database.ServerValue.increment(bags);

        // 3. Inventory Updates (Atomic Increment)
        // Add to current
        atomicUpdates[`inventory/${stage}/${sizeKey}`] = firebase.database.ServerValue.increment(bags);

        // Deduct from prev
        if (deductFromPrev) {
            atomicUpdates[`inventory/${prevStage}/${sizeKey}`] = firebase.database.ServerValue.increment(-bags);
        }

        // Optimistic UI calculation (just for display)
        const currentDailyTotal = (machine.dailyProduction || 0);

        database.ref().update(atomicUpdates)
            .then(() => {
                const totalEl = document.getElementById(`total-${machineId}`);
                if (totalEl) totalEl.textContent = `${currentDailyTotal + bags} bags`;
                App.ui.showToast(`+1 Bag Recorded for ${machineName}`, 'success');
            })
            .catch(err => {
                console.error('Add Bag Failed', err);
                alert('Shown Toast: Failed to save production.');
            });

        // Log action (fire-and-forget)
        const sizeLabel = App.utils.resolveSizeName(sizeId);
        recordActionLog('Production Entry', `${machineName} +1 bag recorded`, {
            machineId, size: sizeLabel, bags: 1, stage, prevStage: deductFromPrev ? prevStage : null, reason: '+1 button'
        });
    }

    function resetClicker(machineId) {
        if (!confirm('Reset daily total?')) return;

        const machine = App.state.machines.find(m => m.id === machineId);
        if (!machine) return;

        const atomicUpdates = {};

        // Reset Machine Stats (Root Path)
        atomicUpdates[`machines/${machineId}/dailyProduction`] = 0;
        atomicUpdates[`machines/${machineId}/clickerCount`] = 0;

        database.ref().update(atomicUpdates)
            .then(() => {
                const totalEl = document.getElementById(`total-${machineId}`);
                if (totalEl) totalEl.textContent = `0 bags`;
                App.ui.showToast(`Counter reset for ${getMachineDisplayName(machine)}`, 'success');
            })
            .catch(err => alert('Failed to reset counter'));

        // Log action (fire-and-forget)
        recordActionLog('Production Reset', `${getMachineDisplayName(machine)} counter reset`, {
            machineId,
            previousTotal: machine.dailyProduction
        });
    }

    // Expose functions globally
    window.renderProductionEntryTab = renderProductionEntryTab;
    window.recordProduction = recordProduction;
    window.addOneBag = addOneBag;
    window.resetClicker = resetClicker;
})();
