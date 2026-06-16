import os
import time
import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

app = Flask(__name__)

# Simple in-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION = 600  # 10 minutes (in seconds)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_release_notes():
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        xml_content = response.content
    except Exception as e:
        print(f"Error fetching feed: {e}")
        return None

    try:
        root = ET.fromstring(xml_content)
        # Handle the Atom XML namespace
        namespace = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        
        for entry in root.findall('atom:entry', namespace):
            title_el = entry.find('atom:title', namespace)
            updated_el = entry.find('atom:updated', namespace)
            id_el = entry.find('atom:id', namespace)
            
            # Find the alternate link
            link_url = ""
            for link in entry.findall('atom:link', namespace):
                if link.get('rel') == 'alternate':
                    link_url = link.get('href')
                    break
            if not link_url:
                link_url = "https://cloud.google.com/bigquery/docs/release-notes"

            date_str = title_el.text if title_el is not None else "Unknown Date"
            updated_str = updated_el.text if updated_el is not None else ""
            entry_id = id_el.text if id_el is not None else ""
            
            content_el = entry.find('atom:content', namespace)
            updates = []
            
            if content_el is not None and content_el.text:
                html_content = content_el.text
                soup = BeautifulSoup(html_content, 'html.parser')
                
                # The Cloud Release notes typically group elements under <h3> tags
                # (e.g. <h3>Feature</h3>, <h3>Issue</h3>, <h3>Change</h3>)
                h3s = soup.find_all('h3')
                
                if not h3s:
                    # Fallback: treat the entire content block as a single update
                    plain_text = soup.get_text(separator=' ').strip()
                    # Normalize whitespace
                    plain_text = " ".join(plain_text.split())
                    updates.append({
                        "id": f"{entry_id}_0" if entry_id else str(time.time()),
                        "type": "Information",
                        "content_html": str(soup),
                        "content_text": plain_text
                    })
                else:
                    for i, h3 in enumerate(h3s):
                        update_type = h3.get_text().strip()
                        
                        # Collect sibling elements until the next h3 tag
                        siblings = []
                        next_node = h3.next_sibling
                        while next_node and next_node.name != 'h3':
                            if next_node.name is not None:
                                siblings.append(next_node)
                            elif str(next_node).strip() and not isinstance(next_node, str):
                                # Some text nodes might be comments or navigable string types we can drop or wrap
                                pass
                            next_node = next_node.next_sibling
                        
                        # Build HTML representation of siblings
                        sibling_htmls = [str(node) for node in siblings]
                        update_html = "".join(sibling_htmls).strip()
                        
                        # Clean up text representation for Tweets
                        temp_soup = BeautifulSoup(update_html, 'html.parser')
                        update_text = temp_soup.get_text(separator=' ').strip()
                        # Normalize whitespace
                        update_text = " ".join(update_text.split())
                        
                        updates.append({
                            "id": f"{entry_id}_{i}" if entry_id else f"{date_str}_{i}",
                            "type": update_type,
                            "content_html": update_html,
                            "content_text": update_text
                        })
            
            # Only add entries that have actual update notes
            if updates:
                entries.append({
                    "date": date_str,
                    "updated": updated_str,
                    "url": link_url,
                    "updates": updates
                })
            
        return entries
    except Exception as e:
        print(f"Error parsing feed XML: {e}")
        import traceback
        traceback.print_exc()
        return None

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Return from cache if valid and refresh not requested
    if cache["data"] and not force_refresh and (current_time - cache["last_fetched"] < CACHE_DURATION):
        return jsonify({
            "status": "success",
            "source": "cache",
            "cached_at": cache["last_fetched"],
            "data": cache["data"]
        })
        
    # Fetch and parse
    data = parse_release_notes()
    if data is not None:
        cache["data"] = data
        cache["last_fetched"] = current_time
        return jsonify({
            "status": "success",
            "source": "live",
            "cached_at": current_time,
            "data": data
        })
    else:
        # If live fetch fails but we have cached data, fall back to cache
        if cache["data"]:
            return jsonify({
                "status": "fallback",
                "source": "cache",
                "cached_at": cache["last_fetched"],
                "data": cache["data"],
                "error": "Failed to fetch live feed. Showing cached version."
            })
        return jsonify({
            "status": "error",
            "message": "Failed to fetch and parse release notes feed."
        }), 500

if __name__ == '__main__':
    # Use standard host and port
    app.run(host='127.0.0.1', port=8080, debug=True)
