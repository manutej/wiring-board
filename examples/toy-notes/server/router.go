package server

import "os"

// Route dispatches one wire method.
func Route(method string, params map[string]any) (any, error) {
	switch method {
	case "notes.add":
		name, _ := params["name"].(string)
		return add(name)
	case "notes.list":
		return list()
	case "notes.remove":
		return remove(params["id"].(string))
	case "notes.search":
		return search(params["q"].(string))
	case "notes.export":
		return export()
	case "notes.compact":
		return compact()
	}
	return nil, nil
}

func storeDir() string { return os.Getenv("NOTES_DIR") }

func token() string { return os.Getenv("NOTES_TOKEN") }
