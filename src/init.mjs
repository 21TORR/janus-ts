import {globSync} from "glob";
import {getLibPath} from "./dir.mjs";
import {basename, join} from "node:path";
import {copySync, readJSONSync, writeJSONSync} from "fs-extra/esm";
import {readFileSync, existsSync, promises} from "node:fs";
import {Buffer} from "node:buffer";
import deepExtend from "deep-extend";
import deepEqual from "deep-equal-json";

/**
 * Packages that are removed from the (dev) dependencies when initializing
 */
const DEPENDENCIES_TO_REMOVE = [
	"prettier-package-json",
];


export function getSupportedAppTypes ()
{
	const files = globSync(getLibPath("_init") + "/*/");

	return files.map(
		dir => basename(dir)
	);
}


/**
 * @param {string} appType
 * @return {Promise<Array<{file: string, changed?: boolean, removed?: boolean}>>}
 */
export async function initializeAppType (appType)
{
	if (!getSupportedAppTypes().includes(appType))
	{
		throw new Error(`Unknown tool: ${appType}`);
	}

	const sourceDir = getLibPath(`_init/${appType}`);
	const targetDir = process.cwd();

	const filesToCopy = globSync("*", {
		cwd: sourceDir,
		dot: true,
		nodir: true,
	});

	const filesToRemove = [
		".eslintrc.yaml",
	];

	let changes = [];

	changes = changes.concat(await Promise.all(filesToRemove.map(async fileName =>
	{
		const targetFilePath = join(targetDir, fileName);

		if (existsSync(targetFilePath))
		{
			await promises.unlink(targetFilePath);

			return {
				file: fileName,
				removed: true,
			};
		}

		return {
			file: fileName,
			removed: false,
		};
	})));

	changes = changes.concat(await Promise.all(filesToCopy.map(async fileName =>
	{
		const sourceFilePath = join(sourceDir, fileName);
		const targetFilePath = join(targetDir, fileName);
		let hasChanged = true;

		if (fileName === "package.json")
		{
			return {
				file: fileName,
				changed: mergePackageJson(sourceFilePath, targetFilePath),
			};
		}

		if (existsSync(targetFilePath))
		{
			const targetStat = await promises.stat(targetFilePath);

			if (targetStat.isDirectory())
			{
				throw new Error(`Could not overwrite ${fileName}, as it is a directory`);
			}

			hasChanged = 0 !== Buffer.compare(readFileSync(sourceFilePath), readFileSync(targetFilePath));
		}

		if (!hasChanged)
		{
			return {
				file: fileName,
				changed: false,
			};
		}

		copySync(sourceFilePath, targetFilePath);

		return {
			file: fileName,
			changed: true,
		};
	})));

	return changes;
}


/**
 * Merges the package json files
 *
 * @param {string} sourcePackageJson
 * @param {string} targetPackageJson
 * @return {boolean} whether the file has changed
 */
function mergePackageJson (sourcePackageJson, targetPackageJson)
{
	const sourceJson = readJSONSync(sourcePackageJson);
	const targetJson = readJSONSync(targetPackageJson);

	const updatedTargetJson = deepExtend({}, targetJson, sourceJson);

	for (const section of ["dependencies", "devDependencies"])
	{
		if (!updatedTargetJson[section])
		{
			continue;
		}

		for (const dependency of DEPENDENCIES_TO_REMOVE)
		{
			delete updatedTargetJson[section][dependency];
		}
	}

	if (deepEqual(targetJson, updatedTargetJson))
	{
		return false;
	}

	writeJSONSync(targetPackageJson, updatedTargetJson, {
		spaces: "\t",
	});

	return true;
}
