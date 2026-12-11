import * as vscode from 'vscode';
import * as fs from 'fs'; // This imports the Node.js file system module, which allows you to work with the file system on your computer. It provides functions to read, write, and manipulate files and directories.
import * as path from 'path'; // This imports the Node.js path module, which provides utilities for working with file and directory paths. It helps you handle file paths in a way that is compatible across different operating systems.
import { execSync } from 'child_process';
interface WrapData {
	activeProjects: Set<string>; // A set to store the names of active projects that have been scanned. A set is used to ensure that each project name is unique and not duplicated.
	filesTouched: number; // It keeps track of the total number of files that have been touched.
	languageCounts: Record<string, number>;
	hourCounts: Record<number, number>;
	totalCommits: number;
	linesAdded: number;
	linesDeleted: number;
	projectsCounts: Record<string,number>
	dailyCounts: Record<string, number>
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
					data.projectsCounts[projectName] = (data.projectsCounts[projectName] || 0) + 1;
                    const dayKey = stat.mtime.toISOString().split('T')[0];
                     data.dailyCounts[dayKey] = (data.dailyCounts[dayKey] || 0) + 1;

				}
			}
		} catch (e) {
			console.log('Error occurred: ', e);
		}
	}
}
function scanGitHistory(projectPath: string, sinceFlag: string, projectName: string, data: WrapData) {
	const gitDir = path.join(projectPath, '.git');
	if (!fs.existsSync(gitDir)) {
		return;
	}

	try {
		const output = execSync(
			`git log --since="${sinceFlag}" --pretty=format:"COMMIT|%ad" --date=short --numstat`,
			{ cwd: projectPath, encoding: 'utf-8' }
		);

		for (const line of output.split('\n')) {
			if (line.startsWith('COMMIT|')) {
				data.totalCommits += 1;
				data.activeProjects.add(projectName);
				data.projectsCounts[projectName] = (data.projectsCounts[projectName] || 0) + 2;
				const datePart = line.split('|')[1]?.trim();
				if (datePart) {
					data.dailyCounts[datePart] = (data.dailyCounts[datePart] || 0) + 1;
				}
			} else if (line.includes('\t')) {
				const [addedStr, deletedStr] = line.split('\t');
				const added = parseInt(addedStr, 10);
				const deleted = parseInt(deletedStr, 10);
				if (!isNaN(added)) data.linesAdded += added;
				if (!isNaN(deleted)) data.linesDeleted += deleted;
			}
		}
	} catch {
		return;
	}
}

interface StorySummary {
	topLanguages: string;
	topProject: string;
	peakHourLabel: string;
	archetype: string;
	percentile: string;
	consistencyScore: string;
	longestStreak: number;
}
const getTopKey = (record: Record<string, number>, fallback: string) => {
		let bestKey = fallback;
		let maxVal = 0;
		for (const [key,val] of Object.entries(record)){
			if (val > maxVal) {
				maxVal = val;
				bestKey = key;
			}
		}
		return bestKey;
	}


function analyzeStory(data: WrapData){
	//Finding the top language of the users by looping through the languageCounts object and keeping track of the language with the highest count.
	const topLanguage = getTopKey(data.languageCounts, 'None yet');
	const topProject = getTopKey(data.projectsCounts, 'None yet');
    let peakHour = 12;
    let maxHourCount = 0;
    for (const [hrStr, count] of Object.entries(data.hourCounts)) {
      if (count > maxHourCount) {
        maxHourCount = count;
        peakHour = Number(hrStr); // Convert string key back to number
      }
    }
   const suffix = peakHour >= 12 ? 'PM' : 'AM';
   const hr12 = peakHour % 12 === 0 ? 12 : peakHour % 12;
   const peakHourLabel = `${hr12}:00 ${suffix}`;

   let archetype = 'Daylight Flow Architect ';
   if (peakHour >= 5 && peakHour <= 9){
	archetype = "Early Bird Deep-Worker 🌅"
   } else if(peakHour >= 0 && peakHour <= 4){
      archetype = 'Midnight Caffeine Goblin 🦉';
   }else if (peakHour >= 20 && peakHour <= 23){
     archetype = 'After-Hours Hustler 🌙';
   }
   else{
	console.log("Daylight Flow Architect ⚡")
   }
   const sortedDays = Object.keys(data.dailyCounts).sort();
   let longestStreak = sortedDays.length > 0 ? 1 : 0;
   let currentStreak = longestStreak;
   for (let i = 1; i < sortedDays.length; i++) {
    const prev = new Date(sortedDays[i - 1]).getTime();
    const curr = new Date(sortedDays[i]).getTime();
     if (curr - prev === 86400000) {
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
     } else {
        currentStreak = 1;
    }
   }

   const activeDays = Object.keys(data.dailyCounts).length;
   const consistencyScore = activeDays > 0 ? `${activeDays} active ${activeDays === 1 ? 'day' : 'days'}` : 'No active days yet';
   const percentile = data.totalCommits >= 20 ? 'Top 10%' : data.totalCommits >= 10 ? 'Top 25%' : 'Building Momentum';

   return { topLanguages: topLanguage, topProject, peakHourLabel, archetype, percentile, consistencyScore, longestStreak };
}

 
function getStoryHtml(label: string, days: number, data: WrapData, s: StorySummary): string {
	let heatmapHtml = '';
	const gridDays = Math.min(days, 90);
	for (let i = gridDays - 1; i >= 0; i--) {
		const d = new Date(Date.now() - i * 86400000).toISOString().split('T')[0];
		const count = data.dailyCounts[d] || 0;
		const color = count === 0 ? '#1e293b' : count < 4 ? '#3730a3' : count < 10 ? '#6366f1' : '#38bdf8';
		heatmapHtml += `<div title="${d}: ${count} actions" style="width:12px;height:12px;border-radius:3px;background:${color};"></div>`;
	}

	const receiptText = `📖 My ${label} via CodeStory for VS Code:\n\n🚀 ${data.activeProjects.size} Active Projects (#1: ${s.topProject})\n💻 ${data.totalCommits} Commits • ${data.filesTouched} Files Edited (+${data.linesAdded}/-${data.linesDeleted})\n🔥 Top Language: ${s.topLanguages}\n⏰ Peak Flow: ${s.peakHourLabel} (${s.archetype})\n📅 Consistency: ${s.consistencyScore} • Best Streak: ${s.longestStreak}d\n\n#CodeStory #BuildInPublic #VSCode`;

	return `<!DOCTYPE html>
	<html lang="en">
	<head>
		<style>
			* { box-sizing: border-box; margin: 0; padding: 0; }
			body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #090d16; color: #f8fafc; display: flex; flex-direction: column; align-items: center; padding: 24px; }
			.tabs { display: flex; gap: 8px; margin-bottom: 18px; }
			.tab { background: #1e293b; color: #94a3b8; border: 1px solid #334155; padding: 8px 14px; border-radius: 20px; cursor: pointer; font-size: 12px; font-weight: 600; }
			.tab.active, .tab:hover { background: #6366f1; color: #fff; border-color: #6366f1; }
			.card { width: 370px; min-height: 510px; border-radius: 22px; padding: 24px; display: flex; flex-direction: column; justify-content: space-between; border: 1px solid #334155; box-shadow: 0 20px 50px rgba(0,0,0,0.6); transition: background 0.35s ease; }
			.bars { display: flex; gap: 6px; margin-bottom: 18px; }
			.bar { flex: 1; height: 4px; background: rgba(255,255,255,0.2); border-radius: 2px; }
			.bar.on { background: #f59e0b; }
			.slide { display: none; flex-direction: column; justify-content: center; flex: 1; }
			.slide.active { display: flex; }
			.kicker { text-transform: uppercase; font-size: 11px; letter-spacing: 2px; color: #fbbf24; font-weight: 700; margin-bottom: 8px; }
			.big { font-size: 48px; font-weight: 900; line-height: 1.1; margin: 8px 0; }
			.sub { font-size: 14px; color: #cbd5e1; line-height: 1.5; margin-top: 8px; }
			.heatmap { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 14px; }
			.receipt { background: #f8fafc; color: #0f172a; border-radius: 14px; padding: 16px; font-family: monospace; }
			.receipt h3 { border-bottom: 2px dashed #0f172a; padding-bottom: 6px; margin-bottom: 8px; font-size: 14px; }
			.receipt p { font-size: 12px; margin: 5px 0; }
			.nav { display: flex; gap: 10px; margin-top: 18px; }
			.nav button { flex: 1; padding: 10px; border-radius: 10px; border: none; font-weight: 700; cursor: pointer; background: rgba(255,255,255,0.14); color: #fff; }
			.copy-btn { width: 100%; margin-top: 12px; padding: 11px; border-radius: 10px; border: none; background: #f59e0b; color: #0f172a; font-weight: 800; cursor: pointer; }
		</style>
	</head>
	<body>
		<div class="tabs">
			<button class="tab ${days === 7 ? 'active' : ''}" onclick="switchPeriod(7, '7 days ago', 'Weekly Story (7 Days)')">⚡ Weekly</button>
			<button class="tab ${days === 30 ? 'active' : ''}" onclick="switchPeriod(30, '30 days ago', 'Monthly Story (30 Days)')">📅 Monthly</button>
			<button class="tab ${days > 30 ? 'active' : ''}" onclick="switchPeriod(365, '2026-01-01', '2026 Yearly Story')">🎆 2026 Wrap</button>
		</div>

		<div class="card" id="box" style="background: linear-gradient(145deg, #1e1b4b, #0f172a);">
			<div class="bars">
				<div class="bar on" id="b0"></div><div class="bar" id="b1"></div><div class="bar" id="b2"></div><div class="bar" id="b3"></div><div class="bar" id="b4"></div>
			</div>

			<div class="slide active" id="s0">
				<div class="kicker">${label}</div>
				<div class="big">${data.activeProjects.size}</div>
				<h2>Active Projects</h2>
				<p class="sub">#1 MVP Project: <strong>${s.topProject}</strong><br/>Total Commits: <strong>${data.totalCommits}</strong> • Files Edited: <strong>${data.filesTouched}</strong></p>
			</div>

			<div class="slide" id="s1">
				<div class="kicker">Consistency & Activity</div>
				<div class="big">${s.longestStreak}d</div>
				<h3>Longest Active Streak</h3>
				<p class="sub">${s.consistencyScore}</p>
				<div class="heatmap">${heatmapHtml}</div>
			</div>

			<div class="slide" id="s2">
				<div class="kicker">Primary Stack & Volume</div>
				<div class="big">${s.topLanguages}</div>
				<h3>#1 Language</h3>
				<p class="sub">Code changes: <strong style="color:#4ade80;">+${data.linesAdded}</strong> / <strong style="color:#f87171;">-${data.linesDeleted}</strong> lines</p>
			</div>

			<div class="slide" id="s3">
				<div class="kicker">Flow State Archetype</div>
				<div class="big">${s.peakHourLabel}</div>
				<h3>${s.archetype}</h3>
				<p class="sub">Your peak coding window based on real file saves and commit timestamps.</p>
			</div>

			<div class="slide" id="s4">
				<div class="receipt">
					<h3>📖 CODESTORY RECEIPT</h3>
					<p><strong>PERIOD:</strong> ${label}</p>
					<p><strong>PROJECTS:</strong> ${data.activeProjects.size} (#1: ${s.topProject})</p>
					<p><strong>COMMITS / FILES:</strong> ${data.totalCommits} / ${data.filesTouched}</p>
					<p><strong>TOP LANGUAGE:</strong> ${s.topLanguages}</p>
					<p><strong>PEAK FLOW:</strong> ${s.peakHourLabel}</p>
					<p><strong>CONSISTENCY:</strong> ${s.consistencyScore}</p>
					<p style="margin-top:8px;border-top:1px dashed #0f172a;padding-top:6px;"><strong>PERSONA:</strong> ${s.archetype}</p>
				</div>
				<button class="copy-btn" onclick="copyReceipt()">📋 Copy Receipt for LinkedIn / X</button>
			</div>

			<div class="nav">
				<button onclick="go(-1)">← Back</button>
				<button onclick="go(1)">Next →</button>
			</div>
		</div>
	</body>

		<script>
			const vscode = acquireVsCodeApi();
			let idx = 0;
			const themes = [
				'linear-gradient(145deg, #1e1b4b, #0f172a)',
				'linear-gradient(145deg, #064e3b, #0f172a)',
				'linear-gradient(145deg, #312e81, #090d16)',
				'linear-gradient(145deg, #78350f, #0f172a)',
				'linear-gradient(145deg, #1e293b, #090d16)'
			];
			function go(step) {
				idx = Math.max(0, Math.min(4, idx + step));
				document.querySelectorAll('.slide').forEach((el, i) => el.classList.toggle('active', i === idx));
				document.querySelectorAll('.bar').forEach((el, i) => el.classList.toggle('on', i <= idx));
				document.getElementById('box').style.background = themes[idx];
			}
			function switchPeriod(days, since, label) {
				vscode.postMessage({ command: 'switchPeriod', days, since, label });
			}
			function copyReceipt() {
				vscode.postMessage({ command: 'copyReceipt', text: ${JSON.stringify(receiptText)} });
			}
		</script>
	</html>`;
}


// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	console.log('Congratulations, your extension "codestory" is now active!');
	const disposable = vscode.commands.registerCommand('codestory.helloWorld', async () => {
		context.subscriptions.push(disposable);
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

		const targetDir: string = rootDir; //We are guaranteeing that rootDir is going to be a string
		const panel = vscode.window.createWebviewPanel(
			'codeStoryPanel',
			'CodeStory',
			vscode.ViewColumn.One,
			{ enableScripts: true }
		);

		const runWrap = (days: number, sinceFlag: string, label: string) => {
			const cutoffTime = Date.now() - days * 24 * 60 * 60 * 1000;
			const data: WrapData = {
				activeProjects: new Set<string>(),
				filesTouched: 0,
				languageCounts: {},
				hourCounts: {},
				totalCommits: 0,
				linesAdded: 0,
				linesDeleted: 0,
				projectsCounts: {},
				dailyCounts: {}
			};

			try {
				for (const project of fs.readdirSync(targetDir)) {
					if (IGNORED.has(project)) {
						continue;
					}
					const projectPath = path.join(targetDir, project);
					try {
						if (fs.statSync(projectPath).isDirectory()) {
							scanFolder(projectPath, cutoffTime, project, data);
							scanGitHistory(projectPath, sinceFlag, project, data);
						}
					} catch {
						continue;
					}
				}
			} catch {
				vscode.window.showErrorMessage('Unable to read the selected projects folder.');
			}

			const summary = analyzeStory(data);
			panel.webview.html = getStoryHtml(label, days, data, summary);
		};

		runWrap(7, '7 days ago', 'Weekly Story (7 Days)');

		panel.webview.onDidReceiveMessage(async (msg: {
			command?: string;
			days?: number;
			since?: string;
			label?: string;
			text?: string;
		}) => {
			if (
				msg.command === 'switchPeriod' &&
				typeof msg.days === 'number' &&
				typeof msg.since === 'string' &&
				typeof msg.label === 'string'
			) {
				runWrap(msg.days, msg.since, msg.label);
			} else if (msg.command === 'copyReceipt' && typeof msg.text === 'string') {
				await vscode.env.clipboard.writeText(msg.text);
				vscode.window.showInformationMessage('📋 Copied your CodeStory receipt to clipboard!');
			}
		});
	});

	
}

// This method is called when your extension is deactivated
export function deactivate() {}
		

		
		