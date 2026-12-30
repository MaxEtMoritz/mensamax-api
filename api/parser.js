import { load } from 'cheerio';
function chunk(arr, len) {
	let chunks = [];
	let i = 0;
	let n = arr.length;
	while (i < n) {
		chunks.push(arr.slice(i, (i += len)));
	}
	return chunks;
}
/**
 * @typedef {Object} MensaplanResponse
 * @property {Object} json parsed json object containing all days as keys and days/ food items as object values
 * @property {Array} days array of days in this mensaplan
 * @property {boolean} hasNext true if there is data available in the next calendar week
 */
/**
 * Parse the result of the MensaMax meal plan fetch.
 * @param {string} input the fetched HTML page
 * @returns {Promise<MensaplanResponse>} parse result of the HTML page
 */
export async function parser(input) {
	let tmp = load(input);
	const hasNext = tmp('#btnVor').attr('disabled') ? false : true;
	// drop all attributes + unneeded elements for better parsing
	tmp('*')
		.removeAttr('valign')
		.removeAttr('colspan')
		.removeAttr('align')
		.removeAttr('border')
		.removeAttr('cellpadding')
		.removeAttr('onclick');
	tmp('img').parent().remove();
	tmp('input').remove();
	tmp('script').remove();
	tmp('#strDetails').parent().parent().remove();
	tmp('table[id^=tblrating]').parent().parent().remove();
	let subElement = tmp('#tblMain');
	let $ = (selector) => tmp(selector, subElement);
	let days = [];
	$('.tdHeader th').each((i, e) => {
		days.push($(e).html());
	});
	days = days.filter((h) => h !== '');
	let categories = [];
	let elements = [];
	subElement
		.children('tbody')
		.children('tr')
		.each((i, category) => {
			let $c = $(category);
			if (!$c.text().trim()) {
				return;
			} else {
				$c.children('td').each((i, day) => {
					let $d = $(day);
					if ($d.children().length == 0) {
						if ($d.attr('style')?.includes('font-weight:bold')) {
							if (!categories.includes($d.text().trim())) {
								categories.push($d.text().trim());
								return;
							}
						} else {
							elements.push([]);
							return;
						}
					} else {
						let items = [];
						$d.find('div').each((i, meal) => {
							let $m = $(meal);
							let allergens = [];
							$m.find('sub>span').each((i, all) => {
								allergens.push($(all).attr('title'));
							});
							$m.children('sub').remove();
							let title = $m
								.text()
								.trim()
								.replace(/^\d[^\s]+/, '')
								.trim();
							items.push({
								title,
								additives_allergies: allergens
							});
						});
						elements.push(items);
					}
				});
			}
		});

	elements = chunk(elements, days.length);
	// parse elements into final json structure
	let out = {};
	let index = 0;
	categories.forEach((c) => {
		let i = 0;
		days.forEach((d) => {
			if (!out[`${days[i]}`]) {
				out[`${days[i]}`] = {};
			}
			out[`${days[i]}`][`${categories[index]}`] = elements[index][i];
			i++;
		});
		index++;
	});
	return {
		json: out,
		days,
		hasNext
	};
}

/**
 * parse the MensaMax imprint page
 * @param {string} input the result of the imprint fetch function
 * @returns {Promise<{
 * canteenInfo: {[key:string]: string},
 * paymentInfo: {[key:string]: string},
 * operatorInfo: {[key:string]: string}
 * }>}the parsed imprint page
 */
export async function parseImpressum(input) {
	var $ = cheerio.load(input);
	let active = null;
	let canteenInfo = {};
	let paymentInfo = {};
	let operatorInfo = {};
	if ($('#hinweis').length > 0) {
		throw new Error(
			`MensaMax Error: ${$('#hinweis').nextAll('span').text()}`
		);
	}
	$('#divInput table tbody')
		.children('tr')
		.each((i, tr) => {
			var c = $('td', tr);
			if (c.length == 1) {
				let header = $(c[0]).text();
				if (header.includes('Bankdaten')) active = paymentInfo;
				else if (header.includes('inhaltlich verantwortlich'))
					active = canteenInfo;
				else if (header.includes('technisch verantwortlich'))
					active = operatorInfo;
				else {
					console.debug('Unknown section: ' + header);
					active = null;
				}
			} else if (active != null && c.length == 2)
				active[$(c[0]).text().replace(':', '')] = $(c[1]).text().trim();
		});
	return { canteenInfo, paymentInfo, operatorInfo };
}
