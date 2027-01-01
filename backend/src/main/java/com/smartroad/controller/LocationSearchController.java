package com.smartroad.controller;

import com.smartroad.dto.LocationSearchResult;
import com.smartroad.service.LocationSearchService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/locations")
public class LocationSearchController {
    private final LocationSearchService locationSearchService;

    public LocationSearchController(LocationSearchService locationSearchService) {
        this.locationSearchService = locationSearchService;
    }

    @GetMapping("/search")
    public List<LocationSearchResult> search(@RequestParam(defaultValue = "") String q) {
        return locationSearchService.search(q);
    }
}
