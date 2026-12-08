import * as vscode from 'vscode';
import * as fs from 'fs'; // This imports the Node.js file system module, which allows you to work with the file system on your computer. It provides functions to read, write, and manipulate files and directories.
import * as path from 'path'; // This imports the Node.js path module, which provides utilities for working with file and directory paths. It helps you handle file paths in a way that is compatible across different operating systems.

interface WrapData {
	activeProjects: Set<string>; // A set to store the names of active projects that have been scanned. A set is used to ensure that each project name is unique and not duplicated.
	filesTouched: number; // It keeps track of the total number of files that have been touched.
	languageCounts: Record<string, number>;
	hourCounts: Record<number, number>;
}

const IGNORED = new Set(['node_modules', '.git', 'venv', '.venv', 'dist', 'build', 'target', '__pycache__', '.vscode']);

const CODE_EXTENSIONS: Record<string, string> = {
	'.js': 'JavaScript',
	'.ts': 'TypeScript',
	'.py': 'Python',
	'.java': 'Java',
	'.tsx': 'React(TSX)',
	'.jsx': 'React(JSX)',
	'.cpp': 'C++',
	'.html': 'HTML',
	'.css': 'CSS'
}; // A hashmap of the different extensions and their names

function scanFolder(dirPath: string, cutoffTime: number, projectName: string, data: WrapData) {
	let files: string[] = [];
	try {
		files = fs.readdirSync(dirPath);
	} catch (err) {
		return;
	}

	for (const file of files) { // For every file in the directory
		if (IGNORED.has(file)) {
			continue;
		}
		const fullPathdir = path.join(dirPath, file);
		try {
			const stat = fs.statSync(fullPathdir);
			if (stat.isDirectory()) {
				scanFolder(fullPathdir, cutoffTime, projectName, data);
			} // This code checks if the current file is a directory. If it is, it recursively calls the scanFolder function to scan the contents of that directory.
			else if (stat.isFile() && stat.mtimeMs >= cutoffTime) {
				const extension = path.extname(file).toLowerCase(); // Get the extension of the current file i.e .js, .html, .css
				const lang = CODE_EXTENSIONS[extension];
				if (lang) {
					data.activeProjects.add(projectName);
					data.filesTouched += 1;
					data.languageCounts[lang] = (data.languageCounts[lang] || 0) + 1;
					const hour = stat.mtime.getHours();
					data.hourCounts[hour] = (data.hourCounts[hour] || 0) + 1;
				}
			}
		} catch (e) {
			console.log('Error occurred: ', e);
		}
	}
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	console.log('Congratulations, your extension "codewrapped" is now active!');

	const disposable = vscode.commands.registerCommand('codewrapped.helloWorld', async () => {
		let rootDir = context.globalState.get<string>('codestory.rootDir');
		if (!rootDir) {
			const picked = await vscode.window.showOpenDialog({
				canSelectFolders: true,
				canSelectFiles: false,
				openLabel: 'Select Your Main Projects Folder'
			});
			if (!picked || picked.length === 0) {
				return;
			}
			rootDir = picked[0].fsPath;
			await context.globalState.update('codestory.rootDir', rootDir);
		}

		const cutoffTime = Date.now() - 7 * 24 * 60 * 60 * 1000;
		const data: WrapData = {
			activeProjects: new Set<string>(),
			filesTouched: 0,
			languageCounts: {},
			hourCounts: {}
		};

		const projects = fs.readdirSync(rootDir);
		for (const project of projects) {
			if (IGNORED.has(project)) {
				continue;
			}
			const projectPath = path.join(rootDir, project);
			try {
				const stat2 = fs.statSync(projectPath);
				if (stat2.isDirectory()) {
					scanFolder(projectPath, cutoffTime, project, data);
				}
			} catch {
				continue;
			}
		}

		vscode.window.showInformationMessage(
			`CodeStory (Weekly Wrap): ${data.activeProjects.size} active projects, ${data.filesTouched} files edited!`
		);
	});

	context.subscriptions.push(disposable);
}

// This method is called when your extension is deactivated
export function deactivate() {}
