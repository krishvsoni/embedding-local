const fs = require('fs');
const path = require('path');

function switchToNewDatabase() {
    console.log('🔄 Switching to new database...');
    
    const envPath = path.join(__dirname, '.env');
    
    try {
        // Read current .env file
        let envContent = fs.readFileSync(envPath, 'utf8');
        
        // Backup original .env
        const backupPath = path.join(__dirname, '.env.backup');
        fs.writeFileSync(backupPath, envContent);
        console.log(`📋 Backup created: ${backupPath}`);
        
        // Replace DATABASE_URL with NEW_DATABASE_URL
        const lines = envContent.split('\n');
        const updatedLines = lines.map(line => {
            if (line.startsWith('DATABASE_URL=') && !line.startsWith('DATABASE_URL_DIRECT')) {
                return `# OLD_${line}`;
            }
            if (line.startsWith('DATABASE_URL_DIRECT=')) {
                return `# OLD_${line}`;
            }
            if (line.startsWith('NEW_DATABASE_URL=')) {
                const newUrl = line.replace('NEW_DATABASE_URL=', '');
                return `DATABASE_URL=${newUrl}\nDATABASE_URL_DIRECT=${newUrl}`;
            }
            return line;
        });
        
        // Write updated .env
        fs.writeFileSync(envPath, updatedLines.join('\n'));
        
        console.log('✅ .env file updated successfully!');
        console.log('📝 Changes made:');
        console.log('  - DATABASE_URL now points to your new database');
        console.log('  - DATABASE_URL_DIRECT now points to your new database');
        console.log('  - Old URLs are commented out with # OLD_ prefix');
        console.log('  - Original .env backed up as .env.backup');
        
    } catch (error) {
        console.error('❌ Failed to update .env file:', error.message);
    }
}

switchToNewDatabase();
